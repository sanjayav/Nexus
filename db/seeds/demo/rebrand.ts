/**
 * Bring the demo organisations of an EXISTING database to the Aeiforo names
 * in ./brand.ts. The demo seed creates them under those names on a new
 * database; this renames the rows a database already holds (production's
 * public demo, a local database seeded before the change) instead of creating
 * duplicates. `seedDemo` runs it first, and `scripts/rebrand-demo.ts` runs it
 * alone (the only way on production, where the demo seed is refused).
 *
 * Scope. Only the four demo organisations, by fixed id, and each only when its
 * slug is one the demo has carried (or, for the global demo, when it is the
 * public demo). Every statement is limited to those ids: rows with their
 * org_id, plus the child tables in CHILD_SCOPES through their parent. Nothing
 * else is read for writing, so customer and trial workspaces cannot change.
 *
 * What changes.
 *   1. every text / jsonb / text[] column of the rows in scope: the retired
 *      names (RULES) are replaced, in order;
 *   2. the identity rows by id: organisations, org_entities, facilities.
 *
 * What never changes: PROTECTED tables (approval records, audit trails, the
 * hash chain, frozen report versions, signatures, artefacts) and SKIPPED
 * columns (hashes, tokens, secrets, storage paths). Retired names left there
 * are reported, not rewritten, because those records are evidence.
 *
 * One transaction; it ends with a check per table that raises (and so rolls
 * everything back) if a retired name is still present in a swept column.
 * Idempotent: a second run finds nothing.
 */
import type { Sql } from '../../../server/platform/db.js'
import { CN_DEMO, CN_ENTITIES, GLOBAL_DEMO, GLOBAL_ENTITIES, GLOBAL_FACILITIES, TRIAL_DEMO } from './brand.js'

// ─── Which organisations ────────────────────────────────────────────────────

interface DemoOrg {
  id: string
  label: string
  /** Slugs this organisation has carried; any other slug means "not the demo" and it is left alone. */
  slugs: readonly string[]
  /** The global demo is also recognised by organisations.is_public_demo (migration 0506). */
  orPublicDemo?: boolean
  /** Identity columns of its organisations row. */
  identity: Record<string, string | null>
}

export const DEMO_ORGS: readonly DemoOrg[] = [
  {
    id: GLOBAL_DEMO.id,
    label: 'global demo',
    slugs: [GLOBAL_DEMO.slug, 'nexus-demo', 'aeiforo-demo', 'pttgc', 'ptt-global-chemical', 'gc-group'],
    orPublicDemo: true,
    identity: {
      name: GLOBAL_DEMO.name,
      slug: GLOBAL_DEMO.slug,
      legal_name: GLOBAL_DEMO.legalName,
      name_zh: GLOBAL_DEMO.nameZh,
      legal_name_zh: GLOBAL_DEMO.legalNameZh,
      industry: GLOBAL_DEMO.industry,
      thai_name: null,
    },
  },
  {
    id: CN_DEMO.id,
    label: 'mainland China demo',
    slugs: [CN_DEMO.slug, 'lvyuan-cn-demo'],
    identity: {
      name: CN_DEMO.name,
      name_zh: CN_DEMO.nameZh,
      legal_name: CN_DEMO.legalName,
      legal_name_zh: CN_DEMO.legalNameZh,
      industry: CN_DEMO.industry,
      slug: CN_DEMO.slug,
      website: CN_DEMO.website,
      stock_code_a: CN_DEMO.stockCodeA,
      stock_code_h: CN_DEMO.stockCodeH,
    },
  },
  {
    id: TRIAL_DEMO.active.orgId,
    label: 'trial example (active)',
    slugs: [TRIAL_DEMO.active.slug, 'brightwater-foods-demo'],
    identity: { name: TRIAL_DEMO.active.name, slug: TRIAL_DEMO.active.slug },
  },
  {
    id: TRIAL_DEMO.expired.orgId,
    label: 'trial example (expired)',
    slugs: [TRIAL_DEMO.expired.slug, 'kestrel-logistics-demo'],
    identity: { name: TRIAL_DEMO.expired.name, slug: TRIAL_DEMO.expired.slug },
  },
]

// ─── The retired names ──────────────────────────────────────────────────────

/** `from` is a Postgres regular expression (ARE); `to` its replacement (`\1` = first group). */
export interface Rule {
  from: string
  to: string
}

const lit = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const say = (from: string, to: string): Rule => ({ from: lit(from), to })
const HAN = '[一-鿿]'

/**
 * Applied in order to every swept value. Longer names come before the names
 * they contain. Nothing on the right-hand side matches a left-hand side, so a
 * second pass changes nothing.
 */
export const RULES: readonly Rule[] = [
  // The first client-specific demo (retired June 2026; scripts/scrub-pttgc.ts renamed most of it).
  say('PTT Global Chemical PCL', GLOBAL_DEMO.name),
  say('PTT Global Chemical', GLOBAL_DEMO.name),
  say('PTTGC Chemicals Thailand', 'Aeiforo Materials UK'),
  say('GC Logistics Terminal', 'Logistics Terminal Epsilon'),
  say('GC Utilities & Power', 'Utilities & Power Eta'),
  say('GC Group', GLOBAL_DEMO.name),
  say('Rayong Refinery', 'Refinery Alpha'),
  say('HMC Polymers', 'Polymers Plant Delta'),
  say('Nava Nakorn Plant', 'Green Chem Plant Zeta'),
  say('Nava Nakorn', 'Green Chem Plant Zeta'),
  say('PTTGC', 'Aeiforo'),
  { from: '\\mPTT\\M', to: 'Aeiforo' },
  // The global demo.
  say('Nexus Demo Workspace Ltd', GLOBAL_DEMO.legalName),
  say('the Nexus Demo Workspace group', GLOBAL_DEMO.name),
  say('Nexus Demo Workspace', GLOBAL_DEMO.name),
  say('Aeiforo Demo', GLOBAL_DEMO.name),
  say('Demo Chemicals Group PCL', 'Aeiforo Group'),
  say('Demo Chemicals Thailand', 'Aeiforo Materials UK'),
  say('Demo Chemicals International (SG)', 'Aeiforo Materials International'),
  say('Demo Chemicals', 'Aeiforo Materials'),
  say('Thai Polyethylene Co.', 'Aeiforo Polymers Ltd'),
  say('Thai Polyethylene', 'Aeiforo Polymers'),
  say('Map Ta Phut Olefins Plant', 'Aeiforo Northern Plant'),
  say('Map Ta Phut Olefins', 'Olefins Plant Beta'),
  say('Rayong Aromatics Complex', 'Aeiforo Eastern Plant'),
  say('Rayong Polyethylene Plant', 'Aeiforo Western Plant'),
  say('Jurong Island Terminal', 'Aeiforo Harbour Terminal'),
  say('Map Ta Phut', 'Northern Plant'),
  say('Rayong', 'Eastern Plant'),
  say('Jurong', 'Harbour Terminal'),
  say('TPE rollup — co-owned with polymer BU', 'Western Plant rollup — co-owned with the Polymers BU'),
  say('operations in Thailand, Singapore and Vietnam', 'operations in the United Kingdom and the Netherlands'),
  // The mainland China demo.
  say('绿源控股集团股份有限公司', CN_DEMO.legalNameZh),
  say('绿源控股集团 (Lvyuan Holdings Group)', CN_DEMO.nameZh),
  say('绿源控股集团', CN_DEMO.nameZh),
  say('Lvyuan Holdings Group', CN_DEMO.name),
  say('lvyuan-cn-demo', CN_DEMO.slug),
  say('lvyuan.example', CN_DEMO.domain),
  say('绿源', CN_DEMO.short),
  say('Lvyuan', 'Aeiforo China'),
  say('lvyuan', 'aeiforo-cn'),
  say('LVYUAN', 'AEIFORO'),
  say('国网计量电量', '电网结算电量'),
  say('国网', '电网'),
  // The two trial examples.
  say('Brightwater Foods', TRIAL_DEMO.active.name),
  say('brightwater-foods-demo', TRIAL_DEMO.active.slug),
  say('brightwater.example', 'aeiforo-labs.example'),
  say('Brightwater', TRIAL_DEMO.active.name),
  say('Kestrel Logistics', TRIAL_DEMO.expired.name),
  say('kestrel-logistics-demo', TRIAL_DEMO.expired.slug),
  say('kestrel.example', 'aeiforo-ventures.example'),
  say('Kestrel', TRIAL_DEMO.expired.name),
  // Chinese typography: a space between Han characters and the Latin brand.
  { from: `(${HAN})Aeiforo`, to: '\\1 Aeiforo' },
  { from: `Aeiforo(${HAN})`, to: 'Aeiforo \\1' },
]

/** One expression that matches any value a rule would change. */
export const RETIRED_PATTERN = RULES.map((r) => `(?:${r.from})`).join('|')

// ─── Which tables ───────────────────────────────────────────────────────────

/** Records that are evidence: never rewritten. Retired names found there are reported. */
export const PROTECTED_TABLES: readonly string[] = [
  'assignment_approvals',
  'audit_event',
  'audit_log',
  'blockchain_records',
  'chain_anchors',
  'platform_audit_log',
  'published_reports',
  'report_artifacts',
  'report_read_receipts',
  'report_signatures',
  'report_versions',
]

/** Tables without an organisation column, reached through a parent that has one. */
export const CHILD_SCOPES: Readonly<Record<string, { fk: string; parent: string }>> = {
  ai_extractions: { fk: 'evidence_id', parent: 'evidence' },
  assignment_comments: { fk: 'assignment_id', parent: 'question_assignments' },
  calculator_input: { fk: 'data_value_id', parent: 'data_value' },
  connector_receipt: { fk: 'data_value_id', parent: 'data_value' },
  emission_sources: { fk: 'facility_id', parent: 'facilities' },
  material_topic_iro: { fk: 'topic_id', parent: 'material_topics' },
  material_topic_stakeholder: { fk: 'topic_id', parent: 'material_topics' },
  xbrl_footnotes: { fk: 'data_value_id', parent: 'data_value' },
}

/**
 * Tables that belong to no organisation (catalogues, platform bookkeeping) or
 * hold nothing nameable (codes, factors, preferences). Never touched. A table
 * that is in none of the lists is reported as unclassified and left alone;
 * `src/test/node/demo-rebrand.integration.test.ts` fails until it is listed.
 */
export const UNSCOPED_TABLES: readonly string[] = [
  'auth_phone_codes',
  'concept_mappings',
  'connector_templates',
  'historical_value',
  'job_runs',
  'password_resets',
  'permissions',
  'platform_operators',
  'questionnaire_item',
  'rate_limit_buckets',
  'role_permissions',
  'schema_migrations',
  'signup_verifications',
  'user_mfa',
  'user_preferences',
  'user_roles',
  'workflow_role_assignment',
]

/** Columns whose value is a hash, a credential or an address of stored bytes. */
const SKIPPED_COLUMN =
  /hash|token|secret|password|_enc$|sha256|checksum|fingerprint|signature|^storage_|_path$|_uri$|_url$|^receipt/

const ORG_COLUMNS = ['org_id', 'organisation_id'] as const

interface Column {
  name: string
  kind: 'text' | 'jsonb' | 'json' | 'array'
  udt: string
}

interface Target {
  table: string
  /** SQL predicate over the bare table that keeps only rows of the organisations in `$ids`. */
  scope: (idsParam: string) => string
  columns: Column[]
  skipped: string[]
}

const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`

interface Catalogue {
  targets: Target[]
  protectedTargets: Target[]
  unclassified: string[]
}

async function readCatalogue(sql: Sql): Promise<Catalogue> {
  const rows = (await sql`
    SELECT c.table_name, c.column_name, c.data_type, c.udt_name
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.is_generated = 'NEVER'
     ORDER BY c.table_name, c.ordinal_position
  `) as Array<{ table_name: string; column_name: string; data_type: string; udt_name: string }>

  const byTable = new Map<string, typeof rows>()
  for (const r of rows) byTable.set(r.table_name, [...(byTable.get(r.table_name) ?? []), r])

  const sweepable = (cols: typeof rows): { columns: Column[]; skipped: string[] } => {
    const columns: Column[] = []
    const skipped: string[] = []
    for (const c of cols) {
      const kind: Column['kind'] | null =
        c.data_type === 'text' || c.data_type === 'character varying'
          ? 'text'
          : c.data_type === 'jsonb'
            ? 'jsonb'
            : c.data_type === 'json'
              ? 'json'
              : c.data_type === 'ARRAY' && (c.udt_name === '_text' || c.udt_name === '_varchar')
                ? 'array'
                : null
      if (!kind) continue
      if (SKIPPED_COLUMN.test(c.column_name)) skipped.push(c.column_name)
      else columns.push({ name: c.column_name, kind, udt: c.udt_name })
    }
    return { columns, skipped }
  }

  const orgColumnOf = (table: string): string | null => {
    if (table === 'organisations') return 'id'
    const cols = byTable.get(table) ?? []
    return ORG_COLUMNS.find((oc) => cols.some((c) => c.column_name === oc)) ?? null
  }
  const scopeOf = (table: string): Target['scope'] | null => {
    const own = orgColumnOf(table)
    if (own) return (ids) => `${q(own)} = ANY(${ids}::uuid[])`
    const child = CHILD_SCOPES[table]
    if (!child) return null
    const parentOrg = orgColumnOf(child.parent)
    const hasFk = (byTable.get(table) ?? []).some((c) => c.column_name === child.fk)
    if (!parentOrg || !hasFk) return null
    return (ids) => `${q(child.fk)} IN (SELECT id FROM ${q(child.parent)} WHERE ${q(parentOrg)} = ANY(${ids}::uuid[]))`
  }

  const out: Catalogue = { targets: [], protectedTargets: [], unclassified: [] }
  for (const [table, cols] of byTable) {
    const { columns, skipped } = sweepable(cols)
    if (PROTECTED_TABLES.includes(table)) {
      // platform_audit_log names its organisation target_org_id.
      const own = table === 'platform_audit_log' ? 'target_org_id' : orgColumnOf(table)
      const all = [...columns, ...skipped.map((name) => ({ name, kind: 'text' as const, udt: 'text' }))]
      if (own && all.length > 0)
        out.protectedTargets.push({
          table,
          scope: (ids) => `${q(own)} = ANY(${ids}::uuid[])`,
          columns: all,
          skipped: [],
        })
      continue
    }
    if (UNSCOPED_TABLES.includes(table)) continue
    const scope = scopeOf(table)
    if (!scope) {
      if (columns.length > 0) out.unclassified.push(table)
      continue
    }
    if (columns.length > 0 || skipped.length > 0) out.targets.push({ table, scope, columns, skipped })
  }
  return out
}

// ─── SQL builders ───────────────────────────────────────────────────────────

/** Rule parameters occupy $1 … $2n; returns the nested regexp_replace over `expr`. */
function replaced(expr: string): string {
  let e = expr
  RULES.forEach((_, i) => {
    e = `regexp_replace(${e}, $${2 * i + 1}, $${2 * i + 2}, 'g')`
  })
  return e
}
const RULE_PARAMS: string[] = RULES.flatMap((r) => [r.from, r.to])
const IDS = `$${RULE_PARAMS.length + 1}`
const PATTERN = `$${RULE_PARAMS.length + 2}`

const asText = (c: Column) => (c.kind === 'text' ? q(c.name) : `${q(c.name)}::text`)
function newValue(c: Column): string {
  if (c.kind === 'text') return replaced(q(c.name))
  if (c.kind === 'jsonb' || c.kind === 'json') return `(${replaced(`${q(c.name)}::text`)})::${c.kind}`
  return `ARRAY(SELECT ${replaced('x')} FROM unnest(${q(c.name)}) WITH ORDINALITY AS u(x, o) ORDER BY o)::${c.udt.replace(/^_/, '')}[]`
}
const anyMatch = (cols: Column[]) => cols.map((c) => `${asText(c)} ~ ${PATTERN}`).join(' OR ')

// ─── Plan ───────────────────────────────────────────────────────────────────

export interface OrgPlan {
  id: string
  label: string
  /** 'missing' = no such organisation; 'foreign' = the id exists but is not the demo (left alone). */
  state: 'in_scope' | 'missing' | 'foreign'
  slug: string | null
  name: string | null
  /** For review: the demo's logo is not changed by this tool. */
  logoUrl: string | null
}

export interface Change {
  table: string
  column: string
  rows: number
  samples: Array<{ before: string; after: string }>
}

export interface RebrandPlan {
  orgs: OrgPlan[]
  /** Organisation ids every statement is limited to. */
  ids: string[]
  /** Retired names replaced in rows of the organisations in scope. */
  sweep: Change[]
  /** Identity rows set by id (organisations, org_entities, facilities). */
  identity: Change[]
  /** Retired names in protected tables or skipped columns: reported, never rewritten. */
  leftAsEvidence: Array<{ table: string; column: string; rows: number }>
  /** Tables that are in none of the lists: not touched. */
  unclassified: string[]
  /** Reasons the change cannot be applied (a new slug or sign-in email is already taken elsewhere). */
  blockers: string[]
  total: number
}

interface RowSet {
  table: string
  id: string
  orgColumn: string | null
  orgId: string
  set: Record<string, string | number | null>
}

function identityRows(ids: string[]): RowSet[] {
  const rows: RowSet[] = []
  for (const o of DEMO_ORGS)
    if (ids.includes(o.id))
      rows.push({ table: 'organisations', id: o.id, orgColumn: null, orgId: o.id, set: o.identity })
  if (ids.includes(GLOBAL_DEMO.id)) {
    for (const e of GLOBAL_ENTITIES)
      rows.push({
        table: 'org_entities',
        id: e.id,
        orgColumn: 'org_id',
        orgId: GLOBAL_DEMO.id,
        set: { name: e.name, code: e.code, country: e.country, industry: e.industry },
      })
    for (const [id, name, code, location, , lat, lng] of GLOBAL_FACILITIES)
      rows.push({
        table: 'facilities',
        id,
        orgColumn: 'org_id',
        orgId: GLOBAL_DEMO.id,
        set: { name, code, location, country: GLOBAL_DEMO.country, latitude: lat, longitude: lng },
      })
  }
  if (ids.includes(CN_DEMO.id))
    for (const e of CN_ENTITIES)
      rows.push({
        table: 'org_entities',
        id: e.id,
        orgColumn: 'org_id',
        orgId: CN_DEMO.id,
        set: { name: e.name, code: e.code, country: '中国', industry: e.industry },
      })
  return rows
}

const same = (a: string | null | undefined, b: string | number | null): boolean =>
  a === null || a === undefined || b === null ? (a ?? null) === b : typeof b === 'number' ? Number(a) === b : a === b

const clip = (s: string | number | null | undefined): string => {
  const t = `${s ?? ''}`.replace(/\s+/g, ' ')
  return t.length > 140 ? `${t.slice(0, 140)}…` : t
}

/** Column names of the given tables, so an identity column an older schema lacks is skipped. */
async function columnsOf(sql: Sql, tables: string[]): Promise<Map<string, Set<string>>> {
  const rows = (await sql`
    SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY(${tables}::text[])
  `) as Array<{ table_name: string; column_name: string }>
  const out = new Map<string, Set<string>>()
  for (const r of rows) out.set(r.table_name, (out.get(r.table_name) ?? new Set<string>()).add(r.column_name))
  return out
}

export async function planDemoRebrand(sql: Sql): Promise<RebrandPlan> {
  const plan: RebrandPlan = {
    orgs: [],
    ids: [],
    sweep: [],
    identity: [],
    leftAsEvidence: [],
    unclassified: [],
    blockers: [],
    total: 0,
  }

  // 1. Which demo organisations exist here, and are they the demo?
  const found = (await sql`
    SELECT id::text AS id, name, slug, to_jsonb(o)->>'is_public_demo' AS public_demo, to_jsonb(o)->>'logo_url' AS logo_url
      FROM organisations o WHERE id = ANY(${DEMO_ORGS.map((o) => o.id)}::uuid[])
  `) as Array<{ id: string; name: string; slug: string | null; public_demo: string | null; logo_url: string | null }>
  for (const o of DEMO_ORGS) {
    const row = found.find((r) => r.id === o.id)
    const isDemo = !!row && (o.slugs.includes(row.slug ?? '') || (!!o.orPublicDemo && row.public_demo === 'true'))
    plan.orgs.push({
      id: o.id,
      label: o.label,
      state: !row ? 'missing' : isDemo ? 'in_scope' : 'foreign',
      slug: row?.slug ?? null,
      name: row?.name ?? null,
      logoUrl: row?.logo_url ?? null,
    })
    if (isDemo) plan.ids.push(o.id)
  }
  if (plan.ids.length === 0) return plan

  const catalogue = await readCatalogue(sql)
  plan.unclassified = catalogue.unclassified
  const params = [...RULE_PARAMS, plan.ids, RETIRED_PATTERN]

  // 2. Retired names in the rows in scope.
  for (const t of catalogue.targets) {
    if (t.columns.length > 0) {
      const counts = (
        await sql.query(
          `SELECT ${t.columns.map((c, i) => `count(*) FILTER (WHERE ${asText(c)} ~ $2) AS c${i}`).join(', ')}
             FROM ${q(t.table)} WHERE ${t.scope('$1')} AND (${t.columns.map((c) => `${asText(c)} ~ $2`).join(' OR ')})`,
          [plan.ids, RETIRED_PATTERN],
        )
      )[0] as Record<string, string | number>
      for (const [i, c] of t.columns.entries()) {
        const rows = Number(counts[`c${i}`] ?? 0)
        if (rows === 0) continue
        const samples = (await sql.query(
          `SELECT DISTINCT ${asText(c)} AS before, (${newValue(c)})::text AS after
             FROM ${q(t.table)} WHERE ${t.scope(IDS)} AND ${asText(c)} ~ ${PATTERN} ORDER BY 1 LIMIT 3`,
          params,
        )) as Array<{ before: string; after: string }>
        plan.sweep.push({
          table: t.table,
          column: c.name,
          rows,
          samples: samples.map((s) => ({ before: clip(s.before), after: clip(s.after) })),
        })
      }
    }
    for (const name of t.skipped) {
      const n = (await sql.query(
        `SELECT count(*)::int AS n FROM ${q(t.table)} WHERE ${t.scope('$1')} AND ${q(name)}::text ~ $2`,
        [plan.ids, RETIRED_PATTERN],
      )) as Array<{ n: number }>
      const rows = n[0]?.n ?? 0
      if (rows > 0) plan.leftAsEvidence.push({ table: t.table, column: name, rows })
    }
  }
  for (const t of catalogue.protectedTargets)
    for (const c of t.columns) {
      const n = (await sql.query(
        `SELECT count(*)::int AS n FROM ${q(t.table)} WHERE ${t.scope('$1')} AND ${q(c.name)}::text ~ $2`,
        [plan.ids, RETIRED_PATTERN],
      )) as Array<{ n: number }>
      const rows = n[0]?.n ?? 0
      if (rows > 0) plan.leftAsEvidence.push({ table: t.table, column: c.name, rows })
    }

  // 3. Identity rows, by id. Compared with what the sweep leaves behind, so a value is counted once.
  const present = await columnsOf(sql, ['organisations', 'org_entities', 'facilities'])
  for (const r of identityRows(plan.ids)) {
    const cols = Object.keys(r.set).filter((c) => present.get(r.table)?.has(c))
    if (cols.length === 0) continue
    const cur = (await sql.query(
      `SELECT ${cols.map((c) => `${replaced(`(to_jsonb(t)->>'${c}')`)} AS ${q(c)}`).join(', ')}
         FROM ${q(r.table)} t WHERE id = ${IDS}::uuid AND ${r.orgColumn ? `${q(r.orgColumn)} = ${PATTERN}::uuid` : `${PATTERN}::uuid IS NOT NULL`}`,
      [...RULE_PARAMS, r.id, r.orgId],
    )) as Array<Record<string, string | null>>
    if (!cur[0]) continue
    for (const c of cols) {
      const before = cur[0][c]
      const after = r.set[c] ?? null
      if (same(before, after)) continue
      const existing = plan.identity.find((x) => x.table === r.table && x.column === c)
      const sample = { before: clip(before ?? '(none)'), after: clip(after ?? '(none)') }
      if (existing) {
        existing.rows += 1
        if (existing.samples.length < 3) existing.samples.push(sample)
      } else plan.identity.push({ table: r.table, column: c, rows: 1, samples: [sample] })
    }
  }

  // 4. Would a new slug or sign-in email collide with a row outside the change?
  for (const o of DEMO_ORGS) {
    if (!plan.ids.includes(o.id) || !o.identity.slug) continue
    const taken = (await sql`
      SELECT id::text AS id FROM organisations WHERE slug = ${o.identity.slug} AND id <> ${o.id}::uuid
    `) as Array<{ id: string }>
    if (taken[0]) plan.blockers.push(`slug "${o.identity.slug}" is already used by organisation ${taken[0].id}`)
  }
  const emails = (await sql.query(
    `SELECT u.email AS before, other.email AS taken
       FROM users u JOIN users other ON other.email = ${replaced('u.email')} AND other.id <> u.id
      WHERE u.org_id = ANY(${IDS}::uuid[]) AND u.email ~ ${PATTERN}`,
    params,
  )) as Array<{ before: string; taken: string }>
  for (const e of emails)
    plan.blockers.push(`sign-in email ${e.before} would become ${e.taken}, which another user holds`)

  plan.total = [...plan.sweep, ...plan.identity].reduce((n, c) => n + c.rows, 0)
  return plan
}

// ─── Apply ──────────────────────────────────────────────────────────────────

export interface RebrandResult extends RebrandPlan {
  applied: boolean
}

/**
 * Apply the plan in one transaction. Re-reads nothing from the plan but the
 * organisation ids: each statement recomputes its rows, so a plan that has
 * gone stale cannot write a stale value.
 */
export async function applyDemoRebrand(
  sql: Sql,
  plan: RebrandPlan,
  operator: { email: string; reason?: string } = { email: 'db/seeds/demo/rebrand.ts' },
): Promise<RebrandResult> {
  if (plan.blockers.length > 0) throw new Error(`Demo rebrand refused:\n  ${plan.blockers.join('\n  ')}`)
  if (plan.ids.length === 0 || plan.total === 0) return { ...plan, applied: false }

  const catalogue = await readCatalogue(sql)
  const params = [...RULE_PARAMS, plan.ids, RETIRED_PATTERN]
  const targets = catalogue.targets.filter((t) => t.columns.length > 0)
  const present = await columnsOf(sql, ['organisations', 'org_entities', 'facilities'])

  await sql.transaction((tx) => [
    // 1. Sweep.
    ...targets.map((t) =>
      tx.query(
        `UPDATE ${q(t.table)} SET ${t.columns
          .map((c) => `${q(c.name)} = CASE WHEN ${asText(c)} ~ ${PATTERN} THEN ${newValue(c)} ELSE ${q(c.name)} END`)
          .join(', ')}
          WHERE ${t.scope(IDS)} AND (${anyMatch(t.columns)})`,
        params,
      ),
    ),
    // 2. Identity rows by id.
    ...identityRows(plan.ids).flatMap((r) =>
      Object.entries(r.set)
        .filter(([c]) => present.get(r.table)?.has(c))
        .map(([c, v]) =>
          tx.query(
            `UPDATE ${q(r.table)} t SET ${q(c)} = $1::text${typeof v === 'number' ? '::numeric' : ''}
            WHERE id = $2 AND ${r.orgColumn ? `${q(r.orgColumn)} = $3` : '$3::uuid IS NOT NULL'}
              AND (to_jsonb(t)->>'${c}') IS DISTINCT FROM $1::text${typeof v === 'number' ? '::numeric::text' : ''}`,
            [v === null ? null : String(v), r.id, r.orgId],
          ),
        ),
    ),
    // 3. Nothing retired may be left in a swept column: otherwise raise, and roll everything back.
    ...targets.map((t) =>
      tx.query(
        `SELECT CASE WHEN count(*) > 0
                     THEN ('demo rebrand left ' || count(*) || ' row(s) with a retired name in ${t.table}')::int
                     ELSE 0 END AS left_over
           FROM ${q(t.table)} WHERE ${t.scope('$1')} AND (${t.columns.map((c) => `${asText(c)} ~ $2`).join(' OR ')})`,
        [plan.ids, RETIRED_PATTERN],
      ),
    ),
    // 4. One operator audit row per organisation.
    tx.query(
      `INSERT INTO platform_audit_log (operator_user_id, operator_email, action, target_org_id, details)
       SELECT NULL, $1, 'demo.rebranded', o.id,
              jsonb_build_object('tool', 'db/seeds/demo/rebrand.ts', 'reason', $2::text, 'rows', $3::int)
         FROM unnest($4::uuid[]) AS o(id)`,
      [operator.email, operator.reason ?? 'demo workspaces renamed to Aeiforo entities', plan.total, plan.ids],
    ),
  ])
  return { ...plan, applied: true }
}

/** Plan, and apply when asked. Used by the demo seed (apply) and the CLI. */
export async function rebrandDemoOrgs(
  sql: Sql,
  opts: { apply: boolean; operator?: { email: string; reason?: string } },
): Promise<RebrandResult> {
  const plan = await planDemoRebrand(sql)
  return opts.apply ? applyDemoRebrand(sql, plan, opts.operator) : { ...plan, applied: false }
}

/** The plan as the text a reviewer reads (the CLI's dry-run output). */
export function describeRebrand(plan: RebrandPlan): string[] {
  const out: string[] = []
  out.push('Organisations')
  for (const o of plan.orgs) {
    const what =
      o.state === 'missing'
        ? 'not in this database'
        : o.state === 'foreign'
          ? `NOT the demo (slug "${o.slug}", name "${o.name}"): left alone`
          : `in scope · "${o.name}" (${o.slug})${o.logoUrl ? ` · logo ${clip(o.logoUrl)} (not changed; review it)` : ''}`
    out.push(`  ${o.id}  ${o.label.padEnd(24)} ${what}`)
  }
  const section = (title: string, changes: Change[]) => {
    out.push('', `${title}: ${changes.reduce((n, c) => n + c.rows, 0)} value(s) in ${changes.length} column(s)`)
    for (const c of changes) {
      out.push(`  ${`${c.table}.${c.column}`.padEnd(40)} ${String(c.rows).padStart(5)}`)
      for (const s of c.samples) out.push(`      ${s.before}\n   →  ${s.after}`)
    }
  }
  section('Retired names replaced', plan.sweep)
  section('Identity rows set by id', plan.identity)
  if (plan.leftAsEvidence.length > 0) {
    out.push('', 'Left as they are (approval records, audit trails, frozen versions, hashes, storage paths)')
    for (const p of plan.leftAsEvidence)
      out.push(`  ${`${p.table}.${p.column}`.padEnd(40)} ${String(p.rows).padStart(5)}`)
  }
  if (plan.unclassified.length > 0)
    out.push('', `Not classified, not touched: ${plan.unclassified.join(', ')} (add them to rebrand.ts)`)
  if (plan.blockers.length > 0) out.push('', 'Cannot apply:', ...plan.blockers.map((b) => `  ${b}`))
  return out
}
