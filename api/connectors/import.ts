import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import { log, describeError } from '../../server/http/log.js'
import { uuid } from '../../server/http/validate.js'
import {
  activeFacilityCodes,
  findImportTemplate,
  finishImport,
  insertImportedActivity,
  lookupImportFactor,
  startImport,
  type ImportFacilityRow,
} from '../../server/connectors/repo.js'

/**
 * POST /api/connectors/import — imports parsed CSV rows through a connector
 * template into activity_data (status 'draft'). Gated `data.upload`;
 * 10 imports per 5 minutes per organisation, 5,000 rows each.
 *
 * Row failures are collected (first 200 returned and stored on the
 * connector_imports row) with our own validation messages; database errors
 * are logged and reported as a generic "could not be saved".
 */
const body = z.object({
  templateId: uuid,
  fileName: z.string().min(1).max(500),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))).max(5000),
  // Optional override mapping for generic_csv templates (or to extend a system template).
  mappingOverride: z.record(z.string(), z.string()).optional(),
})

/** A row rejected by validation; its message is ours and safe to return. */
class RowError extends Error {}

const ROW_SAVE_FAILED = 'Row could not be saved.'

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

function toInt(v: unknown): number | null {
  const n = toNumber(v)
  return n === null ? null : Math.trunc(n)
}

function compute_co2e_tonnes(activityValue: number, unit: string | null, ef: number): number {
  // Heuristic conversion. EF tables hold kg per unit; the result here is tonnes.
  // - kgCO2e/kWh × MWh → ×1000 (kWh) → /1000 (kg→t) → ×1
  // - kgCO2e/* per unit × units → /1000 (kg→t)
  const u = (unit ?? '').toLowerCase()
  if (u === 'mwh') return (activityValue * 1000 * ef) / 1000
  if (u === 'tj') return (activityValue * 1e6 * ef) / 1e9 // TJ→GJ via *1000, then /1000 kg→t
  return (activityValue * ef) / 1000
}

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'data.upload',
  body,
  handler: async (ctx) => {
    // 10 imports / 5 min × 5K rows = 50K rows / 5 min ceiling per org.
    await ctx.rateLimit({ key: `import:${ctx.orgId}`, windowSeconds: 300, max: 10 })
    const parsed = ctx.body
    const sql = ctx.sql
    const orgId = ctx.orgId

    const template = await findImportTemplate(sql, parsed.templateId)
    if (!template) throw httpError.notFound('template_not_found')
    const mapping: Record<string, string> = { ...(template.mapping ?? {}), ...(parsed.mappingOverride ?? {}) }
    const requiredCols = template.required_columns ?? []

    const facilities = await activeFacilityCodes(sql, orgId)
    const facByCode = new Map<string, ImportFacilityRow>()
    for (const f of facilities) if (f.code) facByCode.set(f.code, f)

    // Create import row up front so the client can track even on partial failure.
    const importId = await startImport(sql, {
      orgId,
      templateId: template.id,
      fileName: parsed.fileName,
      rowsTotal: parsed.rows.length,
      importedBy: ctx.userId,
    })
    if (!importId) throw new AppError(500, 'server_error', { log: 'connector_imports insert returned no id' })

    const errors: Array<{ row: number; error: string }> = []
    let imported = 0
    let failed = 0

    for (const [i, csvRow] of parsed.rows.entries()) {
      const rowNum = i + 2 // 1 = header, data starts at 2 (1-based for human display)

      try {
        // Required-column check (against the source CSV header, pre-mapping).
        for (const col of requiredCols) {
          if (csvRow[col] === undefined || csvRow[col] === null || csvRow[col] === '') {
            throw new RowError(`Missing required column "${col}"`)
          }
        }

        const get = (target: string): unknown => {
          const src = mapping[target]
          if (!src) return undefined
          return csvRow[src]
        }

        const periodYear = toInt(get('period_year'))
        const periodMonth = toInt(get('period_month'))
        const facilityCode = get('facility_code')
        const activityValue = toNumber(get('activity_value'))

        if (periodYear === null) throw new RowError('Invalid or missing period_year')
        if (periodMonth === null || periodMonth < 1 || periodMonth > 12) throw new RowError('Invalid period_month')
        if (activityValue === null) throw new RowError('Invalid or missing activity_value')

        const rowScope = template.scope ?? toInt(get('scope'))
        if (rowScope === null || ![1, 2, 3].includes(rowScope)) throw new RowError('Invalid or missing scope')

        let facilityId: string | null = null
        if (facilityCode) {
          const fac = facByCode.get(String(facilityCode))
          if (!fac) throw new RowError(`Unknown facility code: ${facilityCode}`)
          facilityId = fac.id
        }

        const activityUnit = (get('activity_unit') as string | undefined) ?? null
        const fuelType = (get('fuel_type') as string | undefined) ?? null
        const subcategory = (get('subcategory') as string | undefined) ?? null
        const notes = (get('notes') as string | undefined) ?? null
        const category = template.category ?? (get('category') as string | undefined) ?? null

        let emissionFactor = toNumber(get('emission_factor'))
        let efSource = (get('ef_source') as string | undefined) ?? null
        let co2eTonnes = toNumber(get('co2e_tonnes'))

        // Resolve EF when not provided directly.
        if (emissionFactor === null && template.emission_factor_lookup) {
          const lookup = template.emission_factor_lookup
          const region =
            lookup.region === 'auto'
              ? (facilityId && facByCode.get(String(facilityCode))?.country) || 'GLOBAL'
              : ((lookup.region as string | undefined) ?? 'GLOBAL')
          const lookupCategory = (lookup.category as string | undefined) ?? category
          const lookupFA =
            lookup.fuel_or_activity === 'fuel_type'
              ? (fuelType ?? '')
              : ((lookup.fuel_or_activity as string | undefined) ?? '')

          if (lookupCategory && lookupFA) {
            const ef = await lookupImportFactor(sql, {
              scope: rowScope,
              orgId,
              region,
              category: lookupCategory,
              fuelOrActivity: lookupFA,
            })
            if (ef) {
              emissionFactor = Number(ef.co2e_per_unit)
              efSource = ef.source
            }
          }
        }

        if (co2eTonnes === null && emissionFactor !== null) {
          co2eTonnes = compute_co2e_tonnes(activityValue, activityUnit, emissionFactor)
        }
        if (co2eTonnes === null) co2eTonnes = 0

        await insertImportedActivity(sql, {
          orgId,
          facilityId,
          periodYear,
          periodMonth,
          scope: rowScope,
          category,
          subcategory,
          fuelType,
          activityValue,
          activityUnit,
          emissionFactor,
          efSource,
          co2eTonnes,
          submittedBy: ctx.userId,
          notes,
        })
        imported++
      } catch (rowErr) {
        failed++
        if (rowErr instanceof RowError) {
          errors.push({ row: rowNum, error: rowErr.message })
        } else {
          log.warn('connector_import_row_failed', {
            requestId: ctx.requestId,
            importId,
            row: rowNum,
            ...describeError(rowErr),
          })
          errors.push({ row: rowNum, error: ROW_SAVE_FAILED })
        }
      }
    }

    const finalStatus = failed === 0 ? 'complete' : imported === 0 ? 'failed' : 'complete'
    await finishImport(sql, { importId, orgId, imported, failed, status: finalStatus, errors: errors.slice(0, 200) })

    return {
      ok: imported > 0,
      importId,
      total: parsed.rows.length,
      imported,
      failed,
      errors: errors.slice(0, 200),
    }
  },
})
