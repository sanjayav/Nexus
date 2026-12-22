// EU Taxonomy (Regulation (EU) 2020/852) — alignment disclosures for KPIs on
// Turnover, CapEx and OpEx across the six environmental objectives, plus DNSH
// and minimum safeguards.

export type WorkflowRole = 'AUTO' | 'FM' | 'SO' | 'TL'
export type EntryMode = 'Manual' | 'Calculator' | 'Connector'
export type ReportingScope = 'group' | 'jv'

export interface ItemSpec {
  subsection: string
  griCode: string
  lineItem: string
  unit: string | null
  scopeSplit: string | null
  hasTarget: boolean
  requiresCoverage: boolean
  defaultRole: WorkflowRole
  entryMode: EntryMode
}

const SECTION = 'EU Taxonomy Alignment'
const FRAMEWORK_ID = 'eu-taxonomy'
const REPORTING_SCOPE: ReportingScope = 'group'

// Six environmental objectives:
//   1. Climate change mitigation (CCM)
//   2. Climate change adaptation (CCA)
//   3. Sustainable use & protection of water and marine resources (WTR)
//   4. Transition to a circular economy (CE)
//   5. Pollution prevention and control (PPC)
//   6. Protection and restoration of biodiversity and ecosystems (BIO)

const TAX_TURNOVER: ItemSpec[] = [
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-Total',
    lineItem: 'Total Turnover (denominator)',
    unit: 'EUR',
    scopeSplit: 'total',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-CCM',
    lineItem: 'Turnover — Climate change mitigation — eligible %',
    unit: '%',
    scopeSplit: 'ccm_eligible',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-CCM',
    lineItem: 'Turnover — Climate change mitigation — aligned %',
    unit: '%',
    scopeSplit: 'ccm_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-CCA',
    lineItem: 'Turnover — Climate change adaptation — eligible %',
    unit: '%',
    scopeSplit: 'cca_eligible',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-CCA',
    lineItem: 'Turnover — Climate change adaptation — aligned %',
    unit: '%',
    scopeSplit: 'cca_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-WTR',
    lineItem: 'Turnover — Water and marine resources — aligned %',
    unit: '%',
    scopeSplit: 'wtr_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-CE',
    lineItem: 'Turnover — Circular economy — aligned %',
    unit: '%',
    scopeSplit: 'ce_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-PPC',
    lineItem: 'Turnover — Pollution prevention and control — aligned %',
    unit: '%',
    scopeSplit: 'ppc_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'Turnover KPI',
    griCode: 'EU-TAX-TO-BIO',
    lineItem: 'Turnover — Biodiversity and ecosystems — aligned %',
    unit: '%',
    scopeSplit: 'bio_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
]

const TAX_CAPEX: ItemSpec[] = [
  {
    subsection: 'CapEx KPI',
    griCode: 'EU-TAX-CAPEX-Total',
    lineItem: 'Total CapEx (denominator)',
    unit: 'EUR',
    scopeSplit: 'total',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'CapEx KPI',
    griCode: 'EU-TAX-CAPEX-CCM',
    lineItem: 'CapEx — Climate change mitigation — aligned %',
    unit: '%',
    scopeSplit: 'ccm_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'CapEx KPI',
    griCode: 'EU-TAX-CAPEX-CCA',
    lineItem: 'CapEx — Climate change adaptation — aligned %',
    unit: '%',
    scopeSplit: 'cca_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'CapEx KPI',
    griCode: 'EU-TAX-CAPEX-Plan',
    lineItem: 'CapEx plan to extend or expand environmentally sustainable activities (next 5-10 years)',
    unit: 'EUR',
    scopeSplit: 'capex_plan',
    hasTarget: true,
    requiresCoverage: false,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
]

const TAX_OPEX: ItemSpec[] = [
  {
    subsection: 'OpEx KPI',
    griCode: 'EU-TAX-OPEX-Total',
    lineItem: 'Total eligible OpEx (denominator)',
    unit: 'EUR',
    scopeSplit: 'total',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'OpEx KPI',
    griCode: 'EU-TAX-OPEX-CCM',
    lineItem: 'OpEx — Climate change mitigation — aligned %',
    unit: '%',
    scopeSplit: 'ccm_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
  {
    subsection: 'OpEx KPI',
    griCode: 'EU-TAX-OPEX-CCA',
    lineItem: 'OpEx — Climate change adaptation — aligned %',
    unit: '%',
    scopeSplit: 'cca_aligned',
    hasTarget: false,
    requiresCoverage: true,
    defaultRole: 'FM',
    entryMode: 'Manual',
  },
]

const TAX_DNSH: ItemSpec[] = [
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'Do-no-significant-harm (DNSH) assessment — Climate change mitigation',
    unit: 'pass/fail',
    scopeSplit: 'ccm',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'DNSH — Climate change adaptation',
    unit: 'pass/fail',
    scopeSplit: 'cca',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'DNSH — Water and marine resources',
    unit: 'pass/fail',
    scopeSplit: 'wtr',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'DNSH — Circular economy',
    unit: 'pass/fail',
    scopeSplit: 'ce',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'DNSH — Pollution prevention and control',
    unit: 'pass/fail',
    scopeSplit: 'ppc',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'DNSH assessment',
    griCode: 'EU-TAX-DNSH',
    lineItem: 'DNSH — Biodiversity and ecosystems',
    unit: 'pass/fail',
    scopeSplit: 'bio',
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
]

const TAX_SAFE: ItemSpec[] = [
  {
    subsection: 'Minimum safeguards',
    griCode: 'EU-TAX-Safeguards',
    lineItem: 'Alignment with OECD Guidelines for Multinational Enterprises',
    unit: 'pass/fail',
    scopeSplit: null,
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'Minimum safeguards',
    griCode: 'EU-TAX-Safeguards',
    lineItem: 'Alignment with UN Guiding Principles on Business and Human Rights',
    unit: 'pass/fail',
    scopeSplit: null,
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'Minimum safeguards',
    griCode: 'EU-TAX-Safeguards',
    lineItem: 'Alignment with ILO Declaration on Fundamental Principles and Rights at Work',
    unit: 'pass/fail',
    scopeSplit: null,
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
  {
    subsection: 'Minimum safeguards',
    griCode: 'EU-TAX-Safeguards',
    lineItem: 'Alignment with International Bill of Human Rights',
    unit: 'pass/fail',
    scopeSplit: null,
    hasTarget: false,
    requiresCoverage: false,
    defaultRole: 'SO',
    entryMode: 'Manual',
  },
]

export const EU_TAXONOMY_ITEMS: ItemSpec[] = [...TAX_TURNOVER, ...TAX_CAPEX, ...TAX_OPEX, ...TAX_DNSH, ...TAX_SAFE]

import type { Sql } from '../../../../server/platform/db.js'

export async function seedEUTaxonomy(sql: Sql): Promise<void> {
  for (const it of EU_TAXONOMY_ITEMS) {
    await sql`
      INSERT INTO questionnaire_item
        (framework_id, section, subsection, gri_code, line_item, unit, scope_split,
         has_target, requires_coverage, default_workflow_role, entry_mode_default,
         footnote_refs, reporting_scope)
      SELECT
        ${FRAMEWORK_ID}::text, ${SECTION}::text, ${it.subsection}::text, ${it.griCode}::text, ${it.lineItem}::text,
        ${it.unit}::text, ${it.scopeSplit}::text, ${it.hasTarget}::boolean, ${it.requiresCoverage}::boolean,
        ${it.defaultRole}::text, ${it.entryMode}::text, '[]'::jsonb, ${REPORTING_SCOPE}::text
      -- NULL-safe idempotency: the UNIQUE (gri_code, line_item, scope_split,
      -- reporting_scope) constraint treats NULL scope_split as distinct.
      WHERE NOT EXISTS (
        SELECT 1 FROM questionnaire_item q
        WHERE q.gri_code = ${it.griCode}::text AND q.line_item = ${it.lineItem}::text
          AND q.scope_split IS NOT DISTINCT FROM ${it.scopeSplit}::text
          AND q.reporting_scope IS NOT DISTINCT FROM ${REPORTING_SCOPE}::text
      )
      ON CONFLICT (gri_code, line_item, scope_split, reporting_scope) DO NOTHING
    `
  }
}
