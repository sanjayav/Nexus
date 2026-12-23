/**
 * Sample dataset for the Future Reporting preview.
 *
 * Everything here is invented: "Aeiforo Group" is a fictional A+H-listed
 * advanced-materials manufacturer with three subsidiaries and eight bases.
 * No figure comes from, or is written to, the signed-in workspace. Text lives
 * in the `future` locale files (`future.mock.*`, `future.document.*`); this
 * module holds the structure and the numbers so the views stay presentational.
 */

/* ── Guided setup ─────────────────────────────────────────────────────── */

export const FRAMEWORK_IDS = ['hkex', 'sse', 'gri', 'issb'] as const
export type FrameworkId = (typeof FRAMEWORK_IDS)[number]

export interface FrameworkOption {
  id: FrameworkId
  /** Disclosures the framework asks of a manufacturer of this size (illustrative). */
  disclosures: number
  /** Ids in the product's framework catalogue (src/lib/frameworks.ts) this choice stands for. */
  catalogue: readonly string[]
}

export const FRAMEWORK_OPTIONS: readonly FrameworkOption[] = [
  { id: 'hkex', disclosures: 61, catalogue: ['hkex-esg'] },
  { id: 'sse', disclosures: 58, catalogue: ['cn-sse', 'cn-csds'] },
  { id: 'gri', disclosures: 117, catalogue: ['gri'] },
  { id: 'issb', disclosures: 44, catalogue: ['issb-s1', 'issb-s2'] },
]

export const REPORT_LANGUAGES = ['zh', 'en', 'both'] as const
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number]
export type DocLanguage = 'en' | 'zh'

export interface RunConfig {
  year: number
  frameworks: FrameworkId[]
  language: ReportLanguage
  /** The optional "what matters most this year" line. */
  focus: string
}

export const DEFAULT_FRAMEWORKS: FrameworkId[] = ['hkex', 'sse', 'gri']
export const FOCUS_MAX = 80

/** The last three closed reporting years, newest first. */
export function yearOptions(today: Date = new Date()): number[] {
  const latest = today.getFullYear() - (today.getMonth() >= 6 ? 0 : 1)
  return [latest, latest - 1, latest - 2]
}

/** The setup's defaults, prefilled from the workspace where it has an answer. */
export function defaultConfig(input: {
  /** Label of the workspace's open reporting period ("2026", "FY2026"). */
  periodLabel?: string | null
  /** Id of the workspace's active framework in the catalogue. */
  activeFramework?: string | null
  uiLanguage: string
  today?: Date
}): RunConfig {
  const years = yearOptions(input.today)
  const fromPeriod = Number(/(20\d{2})/.exec(input.periodLabel ?? '')?.[1])
  const year = years.includes(fromPeriod) ? fromPeriod : years[0]
  const active = FRAMEWORK_OPTIONS.find((f) => input.activeFramework && f.catalogue.includes(input.activeFramework))
  const frameworks =
    active && !DEFAULT_FRAMEWORKS.includes(active.id) ? [...DEFAULT_FRAMEWORKS, active.id] : DEFAULT_FRAMEWORKS
  return { year, frameworks: FRAMEWORK_IDS.filter((id) => frameworks.includes(id)), language: 'both', focus: '' }
}

/** The language the draft opens in. */
export function initialDocLanguage(config: RunConfig, uiLanguage: string): DocLanguage {
  if (config.language !== 'both') return config.language
  return uiLanguage.startsWith('zh') ? 'zh' : 'en'
}

/* ── Totals that follow the chosen frameworks ─────────────────────────── */

export const SITE_COUNT = 8
const OVERLAP_REUSE = 0.42
const EVIDENCE_SHARE = 0.973
const NEEDS_A_PERSON = 7

export interface RunTotals {
  /** Disclosures required across the chosen frameworks. */
  disclosures: number
  /** Distinct data points after overlapping disclosures are mapped to one. */
  metrics: number
  /** Disclosures answered by a data point another framework already needs. */
  reused: number
  /** Values to collect: each data point across the bases that report it. */
  values: number
  evidenceLinked: number
  evidencePct: number
  /** Values the checks could not clear on their own. */
  flagged: number
  /** Sign-offs the report collected, from the report owner to the Board. */
  signOffs: number
  /** Illustrative estimate of working days saved against a manual cycle. */
  daysSaved: number
}

export function runTotals(frameworks: readonly FrameworkId[]): RunTotals {
  const counts = FRAMEWORK_OPTIONS.filter((f) => frameworks.includes(f.id)).map((f) => f.disclosures)
  const disclosures = counts.reduce((a, b) => a + b, 0)
  const largest = Math.max(0, ...counts)
  const metrics = Math.round(largest + (disclosures - largest) * (1 - OVERLAP_REUSE))
  const values = metrics * SITE_COUNT
  return {
    disclosures,
    metrics,
    reused: disclosures - metrics,
    values,
    evidenceLinked: Math.round(values * EVIDENCE_SHARE),
    evidencePct: EVIDENCE_SHARE * 100,
    flagged: NEEDS_A_PERSON,
    signOffs: SIGN_CHAIN.length,
    daysSaved: 18 + Math.round(disclosures / 18),
  }
}

/* ── Plan ─────────────────────────────────────────────────────────────── */

export const TOPIC_IDS = ['climate', 'safety', 'water', 'waste', 'supply', 'ethics'] as const
export type TopicId = (typeof TOPIC_IDS)[number]

export interface MaterialTopic {
  id: TopicId
  /** Impact on people and the environment, 0–100. */
  impact: number
  /** Financial materiality, 0–100. */
  financial: number
}

export const MATERIAL_TOPICS: readonly MaterialTopic[] = [
  { id: 'climate', impact: 92, financial: 88 },
  { id: 'safety', impact: 86, financial: 61 },
  { id: 'water', impact: 71, financial: 54 },
  { id: 'waste', impact: 64, financial: 47 },
  { id: 'supply', impact: 58, financial: 72 },
  { id: 'ethics', impact: 49, financial: 79 },
]

export const PEOPLE = ['zhou', 'lin', 'shen', 'gu', 'he', 'tang'] as const
export type PersonId = (typeof PEOPLE)[number]

export interface OwnerRow {
  topic: TopicId
  owner: PersonId
  /** Due date as month-day in the year after the reporting year. */
  due: string
}

export const OWNERS: readonly OwnerRow[] = [
  { topic: 'climate', owner: 'he', due: '01-20' },
  { topic: 'safety', owner: 'tang', due: '01-24' },
  { topic: 'water', owner: 'he', due: '01-27' },
  { topic: 'supply', owner: 'zhou', due: '02-07' },
]

/* ── Collect ──────────────────────────────────────────────────────────── */

export const SOURCE_IDS = ['erp', 'bills', 'hr', 'sheets'] as const
export type SourceId = (typeof SOURCE_IDS)[number]

export const SOURCES: ReadonlyArray<{ id: SourceId; records: number }> = [
  { id: 'erp', records: 18240 },
  { id: 'bills', records: 212 },
  { id: 'hr', records: 9860 },
  { id: 'sheets', records: 37 },
]

/** One month's electricity bill for the East China base; the extraction reads the highlighted lines. */
export const BILL = {
  month: 9,
  meter: 'EC-2-0417',
  kwh: 3_186_400,
  tariff: 0.66,
  amount: 2_103_024,
  /** Lines of the bill the extraction cites, top to bottom. */
  fields: ['period', 'meter', 'consumption', 'amount'] as const,
}
export type BillField = (typeof BILL.fields)[number]

export const COLLECTED_IDS = ['electricity', 'gas', 'water', 'hazWaste', 'headcount'] as const
export type CollectedId = (typeof COLLECTED_IDS)[number]

export const COLLECTED: ReadonlyArray<{
  id: CollectedId
  value: number
  unit: string
  source: SourceId
  precision?: number
}> = [
  { id: 'electricity', value: 3186.4, unit: 'MWh', source: 'bills', precision: 1 },
  { id: 'gas', value: 412_600, unit: 'm³', source: 'erp' },
  { id: 'water', value: 21_480, unit: 'm³', source: 'bills' },
  { id: 'hazWaste', value: 31.6, unit: 't', source: 'sheets', precision: 1 },
  { id: 'headcount', value: 1_284, unit: '', source: 'hr' },
]

/** Northern base, purchased electricity: five months of one meter counted twice. */
export const ANOMALY = {
  reported: 73.5,
  previous: 52.4,
  duplicate: 19.6,
  months: 5,
  unit: 'GWh',
  /** Monthly readings (GWh): the last five carry the duplicated meter. */
  monthly: [4.3, 4.1, 4.4, 4.5, 4.4, 4.6, 4.7, 8.4, 8.6, 8.5, 8.4, 8.6],
}
export const anomalyJumpPct = ((ANOMALY.reported - ANOMALY.previous) / ANOMALY.previous) * 100
export const anomalyCorrected = Math.round((ANOMALY.reported - ANOMALY.duplicate) * 10) / 10
export const anomalyCorrectedPct = ((anomalyCorrected - ANOMALY.previous) / ANOMALY.previous) * 100

/* ── Review ───────────────────────────────────────────────────────────── */

export const CHECK_IDS = ['units', 'boundary', 'factors', 'totals', 'outliers'] as const

export const KPI_IDS = ['scope1', 'scope2', 'energy', 'water', 'hazWaste', 'ltifr'] as const
export type KpiId = (typeof KPI_IDS)[number]

export interface Kpi {
  id: KpiId
  current: number
  previous: number
  unit: string
  precision?: number
}

export const KPIS: readonly Kpi[] = [
  { id: 'scope1', current: 48_210, previous: 51_930, unit: 'tCO₂e' },
  { id: 'scope2', current: 212_640, previous: 224_180, unit: 'tCO₂e' },
  { id: 'energy', current: 642_800, previous: 625_100, unit: 'MWh' },
  { id: 'water', current: 1_862_000, previous: 1_948_000, unit: 'm³' },
  { id: 'hazWaste', current: 3_412, previous: 3_655, unit: 't' },
  { id: 'ltifr', current: 0.42, previous: 0.51, unit: '', precision: 2 },
]

export const changePct = (k: Pick<Kpi, 'current' | 'previous'>): number => ((k.current - k.previous) / k.previous) * 100

/* ── Write ────────────────────────────────────────────────────────────── */

const kpi = (id: KpiId): Kpi => KPIS.find((k) => k.id === id) as Kpi

export const EMISSIONS_TOTAL = kpi('scope1').current + kpi('scope2').current
const EMISSIONS_PREVIOUS = kpi('scope1').previous + kpi('scope2').previous
export const emissionsChangePct = ((EMISSIONS_TOTAL - EMISSIONS_PREVIOUS) / EMISSIONS_PREVIOUS) * 100
export const SOLAR_MWH = 38_600
export const solarSharePct = (SOLAR_MWH / kpi('energy').current) * 100
export const energyChangePct = changePct(kpi('energy'))

/** Scope 1 + 2 by year, oldest first; the last entry is the reporting year. */
export const EMISSIONS_TREND: ReadonlyArray<{ offset: number; scope1: number; scope2: number }> = [
  { offset: -3, scope1: 56_900, scope2: 241_500 },
  { offset: -2, scope1: 54_300, scope2: 233_600 },
  { offset: -1, scope1: kpi('scope1').previous, scope2: kpi('scope2').previous },
  { offset: 0, scope1: kpi('scope1').current, scope2: kpi('scope2').current },
]

/** What each citation in the draft points at. */
export const CITATIONS: ReadonlyArray<{ n: number; kpi: 'scope1' | 'scope2' | 'solar'; value: number; unit: string }> =
  [
    { n: 1, kpi: 'scope1', value: kpi('scope1').current, unit: 'tCO₂e' },
    { n: 2, kpi: 'scope2', value: kpi('scope2').current, unit: 'tCO₂e' },
    { n: 3, kpi: 'solar', value: SOLAR_MWH, unit: 'MWh' },
  ]

/* ── Sign ─────────────────────────────────────────────────────────────── */

export const SIGN_CHAIN: ReadonlyArray<{
  step: 'prepared' | 'reviewed' | 'approved' | 'signed'
  person: PersonId
  at: string
}> = [
  { step: 'prepared', person: 'zhou', at: '03-09T10:12' },
  { step: 'reviewed', person: 'lin', at: '03-11T16:40' },
  { step: 'approved', person: 'shen', at: '03-14T09:05' },
  { step: 'signed', person: 'gu', at: '03-18T14:30' },
]

export const ASSURANCE_IDS = ['traceable', 'history', 'factors', 'scope'] as const

/** SHA-256 of the frozen sample report (a fixed illustrative value). */
export const FINGERPRINT = '9f2c41d7a6e05b38c1d94f7e2ab06c53e8d17f40b92a6c15d3e7f8a04b61c2d9'

/* ── Publish ──────────────────────────────────────────────────────────── */

export const REPORT_PAGES = 86

/** The pages of the report the preview typesets, in reading order, with their page numbers. */
export const REPORT_VIEWS = ['cover', 'letter', 'glance', 'climate', 'index'] as const
export type ReportView = (typeof REPORT_VIEWS)[number]
export const VIEW_PAGE: Record<ReportView, number> = { cover: 1, letter: 4, glance: 8, climate: 31, index: 78 }

/** The figures on the "at a glance" page under the headline emissions number. */
export const GLANCE_KPIS: readonly KpiId[] = ['energy', 'water', 'hazWaste', 'ltifr']

/** The files one approved source is exported to (sizes in MB, illustrative). */
export const EXPORT_FILES: ReadonlyArray<{ id: 'pdf' | 'word' | 'xbrl'; suffix: string; mb: number }> = [
  { id: 'pdf', suffix: '.pdf', mb: 8.4 },
  { id: 'word', suffix: '.docx', mb: 2.1 },
  { id: 'xbrl', suffix: '-XBRL.zip', mb: 0.6 },
]
export const exportFileName = (year: number, suffix: string): string => `Aeiforo-ESG-${year}${suffix}`

/** Where the published report lives. `.example` is a reserved domain: it can never resolve. */
export const publicAddress = (year: number): string => `aeiforo-group.example/esg-${year}`

/** The fingerprint as a person quotes it: the first and last characters. */
export const FINGERPRINT_SHORT = `${FINGERPRINT.slice(0, 8)}…${FINGERPRINT.slice(-4)}`

/** Rows of the framework index page: disclosure code, what it covers and the page that answers it. */
export const INDEX_ROWS: ReadonlyArray<{
  framework: FrameworkId
  code: string
  topic: 'emissions' | 'energy'
  page: number
}> = [
  { framework: 'hkex', code: 'A1.2', topic: 'emissions', page: 31 },
  { framework: 'hkex', code: 'A2.1', topic: 'energy', page: 34 },
  { framework: 'sse', code: '§ 21', topic: 'emissions', page: 31 },
  { framework: 'sse', code: '§ 35', topic: 'energy', page: 34 },
  { framework: 'gri', code: '305-1', topic: 'emissions', page: 31 },
  { framework: 'gri', code: '302-1', topic: 'energy', page: 34 },
  { framework: 'issb', code: 'S2 ¶29', topic: 'emissions', page: 31 },
  { framework: 'issb', code: 'S2 ¶33', topic: 'energy', page: 34 },
]
