/**
 * Demo reports — one report in progress per demo org, created through the
 * same lifecycle functions the API uses (so every rule and audit row applies):
 *
 *   Aeiforo Group          《2026 Sustainability Report》 on the FY2026 GRI period,
 *                          owner ro@aeiforo.com, signatory board@aeiforo.com,
 *                          climate + about sections assigned to author@aeiforo.com
 *                          with a draft that cites approved figures.
 *   Aeiforo（中国）控股集团  《2026 年度环境、社会及管治报告》 on the HKEX ESG period,
 *                          owner zhang.lei@, signatory qian.hui@, author he.yun@.
 *                          The cn-sse period is left without a report on purpose:
 *                          e2e/report-lifecycle.spec.ts creates it from the UI.
 *
 * Idempotent (skips a period that already has a report). Demo data only.
 */
import type { Sql } from '../../../server/platform/db.js'
import {
  assignSection,
  createReport,
  loadSections,
  orgPeople,
  saveSection,
  type Actor,
} from '../../../server/reports/lifecycle.js'
import { loadSources, periodsOfYear } from '../../../server/reports/sources.js'
import { CN_DEMO, GLOBAL_DEMO } from './brand.js'

const DEMO_ORG = GLOBAL_DEMO.id
const CN_ORG = CN_DEMO.id

interface Plan {
  org: string
  framework: string
  owner: string
  signatory: string
  author: string
  /** Section → paragraph text; `{cite}` is replaced by the first approved figure whose code starts with `code`. */
  drafts: Array<{ key: string; text: string; code?: string }>
}

const PLANS: Plan[] = [
  {
    org: DEMO_ORG,
    framework: 'gri',
    owner: 'ro@aeiforo.com',
    signatory: 'board@aeiforo.com',
    author: 'author@aeiforo.com',
    drafts: [
      {
        key: 'climate',
        code: '305-3',
        text: 'Our value-chain (Scope 3) emissions for the year were {cite}, measured across the purchased goods, logistics and use-phase categories.',
      },
      {
        key: 'about',
        text: `This report covers ${GLOBAL_DEMO.name} and its operating entities for the calendar year 2026, prepared with reference to the GRI Standards.`,
      },
    ],
  },
  {
    org: CN_ORG,
    framework: 'hkex-esg',
    owner: `zhang.lei@${CN_DEMO.domain}`,
    signatory: `qian.hui@${CN_DEMO.domain}`,
    author: `he.yun@${CN_DEMO.domain}`,
    drafts: [
      {
        key: 'climate',
        code: '305-2',
        text: '2026 年，宜宾基地外购电力产生的范围二温室气体排放（基于位置）为 {cite}，电力二氧化碳排放因子采用生态环境部发布的全国平均值。',
      },
      {
        key: 'about',
        text: `本报告涵盖 ${CN_DEMO.nameZh}及其纳入合并范围的二级单位与生产基地，报告期为 2026 年 1 月 1 日至 2026 年 12 月 31 日。`,
      },
    ],
  },
]

export async function seedDemoReports(sql: Sql, opts: { cn?: boolean } = {}): Promise<{ created: number }> {
  let created = 0
  for (const plan of PLANS) {
    if (plan.org === CN_ORG && opts.cn === false) continue
    const period = (await sql`
      SELECT id, year FROM reporting_periods WHERE org_id = ${plan.org} AND framework_id = ${plan.framework} ORDER BY year DESC LIMIT 1
    `) as Array<{ id: string; year: number }>
    if (!period[0]) continue
    const existing = (await sql`SELECT id FROM reports WHERE period_id = ${period[0].id}`) as unknown[]
    if (existing.length > 0) continue

    const people = await orgPeople(sql, plan.org)
    const actorFor = (email: string): Actor | null => {
      const p = people.find((x) => x.email === email)
      return p ? { id: p.id, email: p.email, permissions: new Set(p.permissions), ip: null } : null
    }
    const owner = actorFor(plan.owner)
    const signatory = actorFor(plan.signatory)
    const author = actorFor(plan.author)
    if (!owner || !signatory || !author) continue

    const { id } = await createReport(sql, plan.org, owner, { periodId: period[0].id, signatoryIds: [signatory.id] })
    created += 1
    const sections = await loadSections(sql, id)
    const sources = [...(await loadSources(sql, plan.org, await periodsOfYear(sql, plan.org, period[0].year))).values()]

    for (const d of plan.drafts) {
      const section = sections.find((s) => s.template_key === d.key)
      if (!section) continue
      await assignSection(sql, plan.org, owner, {
        sectionId: section.id,
        ownerId: author.id,
        reviewerId: owner.id,
        dueDate: `${period[0].year + 1}-03-15`,
      })
      const src = d.code ? sources.find((s) => s.code.startsWith(d.code!) && s.approval) : undefined
      const citeId = crypto.randomUUID()
      const [before = '', after = ''] = d.text.split('{cite}')
      const runs = src
        ? [
            { t: 'text' as const, text: before },
            { t: 'cite' as const, id: citeId },
            { t: 'text' as const, text: after },
          ]
        : [{ t: 'text' as const, text: d.text.replace('{cite}', '') }]
      await saveSection(sql, plan.org, author, {
        sectionId: section.id,
        baseRevision: 0,
        blocks: [{ id: 'b1', type: 'p', runs }],
        newCitations: src ? [{ id: citeId, assignmentId: src.assignmentId }] : [],
      })
    }
  }
  return { created }
}
