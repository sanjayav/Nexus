/**
 * Rendering a frozen report version (server/reports/render.ts → _reportPdf.tsx):
 * every figure comes from the citations pinned in the version, printed the
 * same way the editor shows it, and the zh PDF embeds Noto Sans SC.
 */
import { paragraphsOf, reportInputFromContent, ixbrlRowsFromContent } from '../../../server/reports/render'
import { renderReportPdf } from '../../../server/reports/generator'
import type { ReportContent } from '../../../server/reports/lifecycle'

const CITE = '11111111-1111-4111-8111-111111111111'

function content(language: 'zh' | 'en' = 'zh'): ReportContent {
  return {
    schema: 'nexus.report.content.v1',
    report: {
      id: 'r1',
      title: language === 'zh' ? '2026 年度可持续发展报告' : '2026 Sustainability Report',
      language,
      template: 'cn-sse',
      frameworkId: 'cn-sse',
    },
    organisation: {
      id: 'o1',
      name: 'Aeiforo（中国）控股集团',
      legalName: 'Aeiforo（中国）控股集团股份有限公司',
      country: 'CN',
      stockCodeA: '600001',
      stockCodeH: null,
      uscc: null,
    },
    period: { id: 'p1', year: 2026, startDate: '2026-01-01', endDate: '2026-12-31' },
    sections: [
      {
        id: 's1',
        key: 'climate',
        number: '5.1',
        chapter: '五、环境',
        title: '应对气候变化',
        owner: { id: 'u1', name: '何芸' },
        finalisedBy: { id: 'u2', name: '张磊' },
        finalisedAt: '2026-11-01T00:00:00Z',
        body: {
          v: 1,
          blocks: [
            {
              id: 'b1',
              type: 'p',
              runs: [
                { t: 'text', text: '范围二排放为 ' },
                { t: 'cite', id: CITE },
                { t: 'text', text: '。' },
              ],
            },
          ],
        },
      },
    ],
    citations: [
      {
        id: CITE,
        sectionId: 's1',
        assignmentId: 'a1',
        approvalId: 'ap1',
        approvalHash: 'sha256:x',
        frameworkId: 'gri',
        code: '305-2',
        lineItem: 'Gross location-based energy indirect (Scope 2) GHG emissions',
        label: '范围二排放',
        value: '273744',
        unit: 'tCO2e',
        approvedAt: '2026-10-20T00:00:00Z',
        approvedBy: { id: 'u3', name: '王静' },
      },
    ],
    contentIndex: [{ code: '305-2', lineItem: '范围二排放', status: 'fully', approved: 1, total: 1 }],
  }
}

const fakeSql = (async (strings: TemplateStringsArray) => {
  const text = strings.join('?')
  if (/FROM organisations/.test(text))
    return [
      {
        primary_color: null,
        secondary_color: null,
        logo_mark: null,
        industry: null,
        headquarters: '中国上海',
        website: null,
      },
    ]
  return []
}) as never

const META = {
  versionLabel: 'v1.0',
  candidateLabel: 'v1.0-rc1',
  contentHash: 'a'.repeat(64),
  frozenAt: '2026-11-02T00:00:00Z',
  frozenByName: '张磊',
  final: true,
  signatures: [{ name: '钱慧', signedAt: '2026-11-03T00:00:00Z' }],
  board: { meetingDate: '2026-11-04', resolutionNo: '第五届董事会第十次会议决议', session: null },
}

describe('frozen version → renderer input', () => {
  it('prints cited figures from the pinned value in the report language', () => {
    const c = content('zh')
    const paras = paragraphsOf(c.sections[0].body, new Map(c.citations.map((x) => [x.id, x])), 'zh')
    expect(paras).toEqual([{ type: 'p', text: '范围二排放为 273,744 吨二氧化碳当量。' }])
    const en = paragraphsOf(c.sections[0].body, new Map(c.citations.map((x) => [x.id, x])), 'en')
    expect(en[0].text).toContain('273,744 tCO₂e')
  })

  it('never prints a number for an unpinned citation, only the pending placeholder', () => {
    const c = content('zh')
    c.citations[0].value = null
    const paras = paragraphsOf(c.sections[0].body, new Map(c.citations.map((x) => [x.id, x])), 'zh')
    expect(paras[0].text).toContain('【待审批数据：范围二排放】')
    expect(paras[0].text).not.toMatch(/\d{3},\d{3}/)
  })

  it('builds a 年度 period label (never FY in zh) and carries the sign-off', async () => {
    const input = await reportInputFromContent(fakeSql, {
      orgId: 'o1',
      content: content('zh'),
      meta: META,
      verification: { token: 'tok', baseUrl: 'http://x' },
      publishedBy: '张磊',
      publishedAt: '2026-11-05T00:00:00Z',
    })
    expect(input.period.label).toBe('2026 年度')
    expect(input.framework.reportTitle).toBe('2026 年度可持续发展报告')
    expect(input.signoff).toMatchObject({ versionLabel: 'v1.0', candidateLabel: 'v1.0-rc1', final: true })
    expect(input.metrics).toEqual([
      expect.objectContaining({ gri_code: '305-2', display: '273,744', unit: '吨二氧化碳当量' }),
    ])
    expect(input.narratives).toEqual([])
  })

  it('tags iXBRL facts from the frozen citations with the source framework and line item', () => {
    expect(ixbrlRowsFromContent(content())).toEqual([
      expect.objectContaining({ framework_id: 'gri', gri_code: '305-2', value: 273744, status: 'approved' }),
    ])
  })
})

describe('renderReportPdf — Chinese lifecycle report', () => {
  it('embeds Noto Sans SC and renders chapters, KPI table and colophon', async () => {
    const input = await reportInputFromContent(fakeSql, {
      orgId: 'o1',
      content: content('zh'),
      meta: META,
      verification: { token: 'tok', baseUrl: 'http://x' },
      publishedBy: '张磊',
      publishedAt: '2026-11-05T00:00:00Z',
    })
    const { bytes, sha256 } = await renderReportPdf(input)
    const text = bytes.toString('latin1')
    expect(text).toContain('NotoSansSC')
    expect(text).not.toMatch(/\/BaseFont \/Helvetica\b/)
    expect(sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(bytes.length).toBeLessThan(2 * 1024 * 1024)
  }, 60_000)
})

describe('繁體中文（香港） edition (HKEX)', () => {
  it('converts every human string with shared/zhHant.ts and keeps figures and hashes', async () => {
    const { toHantEdition } = await import('../../../server/reports/render')
    const input = await reportInputFromContent(fakeSql, {
      orgId: 'o1',
      content: content('zh'),
      meta: META,
      verification: { token: 'tok', baseUrl: 'http://x' },
      publishedBy: '张磊',
      publishedAt: '2026-11-05T00:00:00Z',
    })
    const hant = await toHantEdition(input)
    expect(hant.script).toBe('hant')
    expect(hant.framework.reportTitle).toBe('2026 年度可持續發展報告')
    expect(hant.sections![0].paragraphs[0].text).toContain('273,744')
    expect(hant.sections![0].paragraphs[0].text).toMatch(/範圍|排放/)
    expect(hant.signoff!.contentHash).toBe(META.contentHash)
    const { bytes } = await renderReportPdf(hant)
    expect(bytes.length).toBeGreaterThan(1000)
  }, 60_000)
})
