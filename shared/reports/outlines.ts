/**
 * Report outline templates.
 *
 * A report is created from one template, chosen by the organisation's market:
 *   - `cn-sse`: 沪深北交易所《上市公司自律监管指引——可持续发展报告（试行）》 structure
 *     (four pillars 治理 / 战略 / 影响、风险和机遇管理 / 指标与目标 inside 应对气候变化);
 *   - `gri`: a GRI-referenced report with an IFRS S2-style climate chapter.
 *
 * Mandatory sections cannot be left out of a report (they are what a filing
 * must contain). The performance table, content index and colophon are not
 * sections: the renderer generates them from the frozen citations.
 *
 * `feeds` lists the disclosure-code prefixes whose approved values the data
 * picker suggests first for that section.
 */
export type OutlineTemplateId = 'cn-sse' | 'gri'
export type ReportLanguage = 'zh' | 'en'

export interface OutlineSection {
  key: string
  number: string
  chapter: { zh: string; en: string }
  title: { zh: string; en: string }
  mandatory: boolean
  feeds: string[]
}

export interface OutlineTemplate {
  id: OutlineTemplateId
  name: { zh: string; en: string }
  sections: OutlineSection[]
}

const s = (
  key: string,
  number: string,
  chapter: [string, string],
  title: [string, string],
  opts: { mandatory?: boolean; feeds?: string[] } = {},
): OutlineSection => ({
  key,
  number,
  chapter: { zh: chapter[0], en: chapter[1] },
  title: { zh: title[0], en: title[1] },
  mandatory: opts.mandatory ?? false,
  feeds: opts.feeds ?? [],
})

const CN_SSE: OutlineTemplate = {
  id: 'cn-sse',
  name: { zh: '交易所《可持续发展报告指引》结构', en: 'Exchange sustainability reporting guideline structure' },
  sections: [
    s('about', '1', ['一、关于本报告', '1. About this report'], ['关于本报告', 'About this report'], {
      mandatory: true,
      feeds: ['CNSSE-GEN', 'HKEX-PRIN', '2-1', '2-2', '2-3'],
    }),
    s('chair', '2', ['二、董事长致辞', '2. Message from the Chair'], ['董事长致辞', 'Message from the Chair'], {
      feeds: ['2-22'],
    }),
    s('company', '3', ['三、关于我们', '3. About us'], ['关于我们', 'About us'], { feeds: ['2-1', '2-6', '2-7'] }),
    s(
      'gov-structure',
      '4.1',
      ['四、可持续发展治理', '4. Sustainability governance'],
      ['治理架构与董事会声明', 'Governance structure and board statement'],
      { feeds: ['HKEX-GOV', 'CNSSE-GOV', 'CSDS-GOV', 'CASS-G', '2-9'] },
    ),
    s(
      'materiality',
      '4.2',
      ['四、可持续发展治理', '4. Sustainability governance'],
      ['双重重要性评估', 'Double materiality assessment'],
      { mandatory: true, feeds: ['CNSSE-GEN', '3-1', '3-2'] },
    ),
    s(
      'stakeholders',
      '4.3',
      ['四、可持续发展治理', '4. Sustainability governance'],
      ['利益相关方沟通', 'Stakeholder engagement'],
      { feeds: ['2-29'] },
    ),
    s('climate', '5.1', ['五、环境', '5. Environment'], ['应对气候变化', 'Climate change'], {
      mandatory: true,
      feeds: ['CNSSE-CLIM', 'HKEX-CLIM', 'CSDS-CLIM', '305-', '302-'],
    }),
    s(
      'pollution',
      '5.2',
      ['五、环境', '5. Environment'],
      ['污染防治与生态系统保护', 'Pollution prevention and ecosystems'],
      { feeds: ['CNSSE-POL', 'HKEX-A1', '305-7', '306-'] },
    ),
    s('resources', '5.3', ['五、环境', '5. Environment'], ['资源利用与循环经济', 'Resource use and circular economy'], {
      feeds: ['CNSSE-RES', 'CNSSE-WAT', 'HKEX-A2', '302-', '303-'],
    }),
    s(
      'rural',
      '6.1',
      ['六、社会', '6. Society'],
      ['乡村振兴与社会贡献', 'Rural revitalisation and social contribution'],
      { feeds: ['CNSSE-RUR', 'HKEX-B8'] },
    ),
    s('innovation', '6.2', ['六、社会', '6. Society'], ['创新驱动与科技伦理', 'Innovation and science ethics'], {
      feeds: ['CNSSE-INN'],
    }),
    s(
      'supply-chain',
      '6.3',
      ['六、社会', '6. Society'],
      ['供应链安全与平等对待中小企业', 'Supply chain security and fair treatment of SMEs'],
      { feeds: ['CNSSE-SUP', 'HKEX-B5'] },
    ),
    s(
      'product',
      '6.4',
      ['六、社会', '6. Society'],
      ['产品和服务安全与质量', 'Product and service safety and quality'],
      { feeds: ['HKEX-B6'] },
    ),
    s('employees', '6.5', ['六、社会', '6. Society'], ['员工', 'Employees'], {
      feeds: ['CNSSE-EMP', 'HKEX-B1', 'HKEX-B2', 'HKEX-B3', '403-', '404-', '405-'],
    }),
    s('conduct', '7', ['七、可持续发展相关治理', '7. Business conduct'], ['商业行为', 'Business conduct'], {
      feeds: ['CNSSE-SGOV', 'HKEX-B7', '2-27'],
    }),
  ],
}

const GRI: OutlineTemplate = {
  id: 'gri',
  name: { zh: 'GRI 标准参照结构', en: 'GRI-referenced structure' },
  sections: [
    s('about', '1', ['一、关于本报告', '1. About this report'], ['关于本报告', 'About this report'], {
      mandatory: true,
      feeds: ['2-1', '2-2', '2-3', '2-4', '2-5'],
    }),
    s(
      'leadership',
      '2',
      ['二、管理层致辞', '2. Statement from leadership'],
      ['管理层致辞', 'Statement from leadership'],
      { feeds: ['2-22'] },
    ),
    s('organisation', '3', ['三、关于我们', '3. Our organisation'], ['组织与价值链', 'Organisation and value chain'], {
      feeds: ['2-1', '2-6', '2-7'],
    }),
    s('governance', '4', ['四、治理', '4. Governance'], ['治理', 'Governance'], {
      feeds: ['2-9', '2-10', '2-11', '2-12'],
    }),
    s('material-topics', '5', ['五、实质性议题', '5. Material topics'], ['实质性议题', 'Material topics'], {
      mandatory: true,
      feeds: ['3-1', '3-2', '3-3'],
    }),
    s(
      'climate',
      '6',
      ['六、气候', '6. Climate'],
      ['气候：治理、战略、风险管理、指标与目标', 'Climate: governance, strategy, risk management, metrics and targets'],
      { mandatory: true, feeds: ['305-', '302-'] },
    ),
    s('environment', '7', ['七、环境', '7. Environment'], ['水资源与废弃物', 'Water and waste'], {
      feeds: ['303-', '306-'],
    }),
    s('people', '8', ['八、员工', '8. People'], ['员工', 'People'], { feeds: ['403-', '404-', '405-'] }),
    s('ethics', '9', ['九、商业道德与合规', '9. Ethics and compliance'], ['商业道德与合规', 'Ethics and compliance'], {
      feeds: ['2-23', '2-27'],
    }),
    s('communities', '10', ['十、社区', '10. Communities'], ['社区', 'Communities'], { feeds: ['413-'] }),
  ],
}

export const OUTLINE_TEMPLATES: Record<OutlineTemplateId, OutlineTemplate> = { 'cn-sse': CN_SSE, gri: GRI }

/** CN market orgs get the exchange outline; everyone else gets GRI. */
export function templateForMarket(country: string | null | undefined): OutlineTemplateId {
  return (country ?? '').toUpperCase() === 'CN' ? 'cn-sse' : 'gri'
}

/**
 * Report title in the report language. zh never uses "FY" or 财年:
 * 2026 年度可持续发展报告 / 2026 年度环境、社会及管治报告 (HKEX period).
 */
export function reportTitle(year: number, language: ReportLanguage, frameworkId: string): string {
  const esg = frameworkId === 'hkex-esg'
  if (language === 'zh') return esg ? `${year} 年度环境、社会及管治报告` : `${year} 年度可持续发展报告`
  return esg ? `${year} Environmental, Social and Governance Report` : `${year} Sustainability Report`
}

/** Sections of a template, restricted to `keys` (mandatory ones are always kept). No keys = the full outline. */
export function selectSections(template: OutlineTemplateId, keys?: readonly string[] | null): OutlineSection[] {
  const all = OUTLINE_TEMPLATES[template].sections
  if (!keys) return all
  const wanted = new Set(keys)
  return all.filter((x) => x.mandatory || wanted.has(x.key))
}

/** True when a disclosure code is one a section is fed by (prefix match). */
export function feedsSection(section: Pick<OutlineSection, 'feeds'>, code: string | null | undefined): boolean {
  if (!code) return false
  return section.feeds.some((f) => code === f || code.startsWith(f))
}
