/**
 * The sections a user can draft, per framework. `value` is sent to the AI
 * backend (matched against questionnaire section names) and must stay
 * English; `key` maps to the localised label (aiReport.sections.<key>).
 */
export const SECTIONS_BY_FRAMEWORK: Partial<Record<string, { value: string; key: string }[]>> = {
  gri: [
    { value: 'GRI 302 Energy', key: 'gri302' },
    { value: 'GRI 303 Water', key: 'gri303' },
    { value: 'GRI 305 Emissions', key: 'gri305' },
    { value: 'GRI 306 Waste', key: 'gri306' },
    { value: 'GRI 401 Employment', key: 'gri401' },
    { value: 'GRI 403 Occupational Health', key: 'gri403' },
  ],
  csrd: [
    { value: 'ESRS E1 Climate Change', key: 'esrsE1' },
    { value: 'ESRS E2 Pollution', key: 'esrsE2' },
    { value: 'ESRS E3 Water', key: 'esrsE3' },
    { value: 'ESRS E5 Resource Use', key: 'esrsE5' },
    { value: 'ESRS S1 Own Workforce', key: 'esrsS1' },
    { value: 'ESRS G1 Business Conduct', key: 'esrsG1' },
  ],
  tcfd: [
    { value: 'TCFD Governance', key: 'tcfdGovernance' },
    { value: 'TCFD Strategy', key: 'tcfdStrategy' },
    { value: 'TCFD Risk Management', key: 'tcfdRisk' },
    { value: 'TCFD Metrics and Targets', key: 'tcfdMetrics' },
  ],
  cdp: [
    { value: 'CDP C1 Governance', key: 'cdpC1' },
    { value: 'CDP C2 Risks and Opportunities', key: 'cdpC2' },
    { value: 'CDP C6 Emissions Data', key: 'cdpC6' },
    { value: 'CDP C11 Carbon Pricing', key: 'cdpC11' },
  ],
  issb: [
    { value: 'IFRS S2 Governance', key: 'issbGovernance' },
    { value: 'IFRS S2 Strategy', key: 'issbStrategy' },
    { value: 'IFRS S2 Risk Management', key: 'issbRisk' },
    { value: 'IFRS S2 Metrics and Targets', key: 'issbMetrics' },
  ],
  // China pack — values match the SSE / HKEX questionnaire section names.
  'cn-sse': [
    { value: 'Climate — Governance', key: 'sseClimateGov' },
    { value: 'Climate — Strategy', key: 'sseClimateStrategy' },
    { value: 'Climate — Metrics and targets', key: 'sseClimateMetrics' },
    { value: 'Energy use', key: 'sseEnergy' },
    { value: 'Pollutant emissions', key: 'ssePollutants' },
    { value: 'Employees', key: 'sseEmployees' },
    { value: 'Anti-commercial bribery and anti-corruption', key: 'sseAntiBribery' },
  ],
  'hkex-esg': [
    { value: 'A1 Emissions', key: 'hkexA1' },
    { value: 'A2 Use of resources', key: 'hkexA2' },
    { value: 'B1 Employment', key: 'hkexB1' },
    { value: 'B2 Health and safety', key: 'hkexB2' },
    { value: 'B5 Supply chain management', key: 'hkexB5' },
    { value: 'B7 Anti-corruption', key: 'hkexB7' },
  ],
}

export const GLOBAL_FRAMEWORKS = ['gri', 'csrd', 'tcfd', 'cdp', 'issb'] as const
export const CN_FRAMEWORKS = ['cn-sse', 'hkex-esg'] as const
export const TONES = ['formal', 'narrative', 'concise'] as const

export type DraftTone = (typeof TONES)[number]

/** Framework order for the picker: the organisation's own market first. */
export function frameworkOrder(showCn: boolean, isCn: boolean): string[] {
  if (!showCn) return [...GLOBAL_FRAMEWORKS]
  return isCn ? [...CN_FRAMEWORKS, ...GLOBAL_FRAMEWORKS] : [...GLOBAL_FRAMEWORKS, ...CN_FRAMEWORKS]
}

export function firstSection(framework: string): string {
  return SECTIONS_BY_FRAMEWORK[framework]?.[0]?.value ?? ''
}

/** i18n key of a section's label, or null for an unknown value. */
export function sectionKey(framework: string, value: string): string | null {
  const meta = (SECTIONS_BY_FRAMEWORK[framework] ?? []).find((o) => o.value === value)
  return meta ? `aiReport.sections.${meta.key}` : null
}

/** Where to write the narrative by hand for a framework. */
export function editorPathFor(framework: string): string {
  return `/disclosure-editor/${framework.startsWith('cn') || framework === 'hkex-esg' ? framework : 'gri'}`
}
