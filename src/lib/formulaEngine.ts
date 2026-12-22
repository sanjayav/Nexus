/**
 * HyperFormula-backed FormulaEngine (see ./formulas for the façade and pure
 * helpers). Load this module with a dynamic `import()` — it pulls in
 * HyperFormula (~650 KB), which must stay out of route chunks until a sheet
 * actually needs formulas.
 *
 * Licence: HyperFormula is dual-licensed (GPLv3 / commercial). We use the
 * `gpl-v3` key for self-hosted use; see README §8.2.
 */
import { HyperFormula, type DetailedCellError } from 'hyperformula'
import type { CellResult, FormulaEngine } from './formulas'

interface InternalCellError {
  type?: string
  value?: string
  message?: string
}

function isDetailedCellError(v: unknown): v is DetailedCellError {
  if (!v || typeof v !== 'object') return false
  const obj = v as InternalCellError
  return typeof obj.type === 'string' || typeof obj.value === 'string'
}

function toCellResult(raw: unknown): CellResult {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number' || typeof raw === 'string' || typeof raw === 'boolean') return raw
  if (isDetailedCellError(raw)) {
    const err = raw as InternalCellError
    return {
      error: err.value || `#${err.type ?? 'ERROR'}!`,
      message: err.message || 'Formula error',
    }
  }
  return String(raw)
}

/**
 * Build a fresh engine. Each spreadsheet instance owns one — destroy on unmount.
 */
export function createEngine(): FormulaEngine {
  const hf = HyperFormula.buildEmpty({
    licenseKey: 'gpl-v3',
    // useColumnIndex speeds up large COUNTIF/SUMIF columns.
    useColumnIndex: true,
  })
  // Default sheet — callers can add more via addSheet().
  if (hf.getSheetId('Disclosures') === undefined) {
    hf.addSheet('Disclosures')
  }

  const sheetId = (name: string): number => {
    let id = hf.getSheetId(name)
    if (id === undefined) {
      hf.addSheet(name)
      id = hf.getSheetId(name)
    }
    if (id === undefined) throw new Error(`Could not create sheet "${name}"`)
    return id
  }

  return {
    setCell(sheet, row, col, value) {
      const id = sheetId(sheet)
      // HyperFormula treats string "" as empty; pass null through as empty too.
      const cellValue = value === null ? null : value
      hf.setCellContents({ sheet: id, row, col }, [[cellValue as string | number | null]])
    },

    getCellValue(sheet, row, col) {
      const id = hf.getSheetId(sheet)
      if (id === undefined) return null
      return toCellResult(hf.getCellValue({ sheet: id, row, col }))
    },

    getCellFormula(sheet, row, col) {
      const id = hf.getSheetId(sheet)
      if (id === undefined) return undefined
      const f = hf.getCellFormula({ sheet: id, row, col })
      return f ?? undefined
    },

    recalculate() {
      // HyperFormula recalcs on every setCellContents. This is a hook for
      // external batchers; today it's a no-op.
    },

    addSheet(name) {
      if (hf.getSheetId(name) === undefined) hf.addSheet(name)
    },

    hasSheet(name) {
      return hf.getSheetId(name) !== undefined
    },

    exportRowMajor(sheet) {
      const id = hf.getSheetId(sheet)
      if (id === undefined) return []
      const rows = hf.getSheetValues(id) as unknown[][]
      return rows.map((r) => r.map(toCellResult))
    },

    destroy() {
      hf.destroy()
    },
  }
}
