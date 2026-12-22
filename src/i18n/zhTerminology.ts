/**
 * Simplified Chinese terminology and typography gate.
 *
 * Ported from the China localisation review §4 and the earlier app's
 * ZH_BANNED list. src/test/unit/zh-terminology.test.ts scans every zh string
 * the product ships (SPA locale files, server message and report
 * dictionaries, role names) against these rules. Justified exceptions live in
 * src/test/unit/zh-terminology.allowlist.ts.
 *
 * Audience: mainland A+H issuers — CSO, 董秘, assurance providers. Register
 * follows the CSRC/MOF 指引 and enterprise OA vocabulary (提交审核 · 审核通过 ·
 * 退回修改 · 驳回 · 待办 · 填报 · 导入模板).
 *
 * Deliberately NOT banned: 投资组合. The old app treated it as jargon, but in
 * this product it is the correct PCAF financed-emissions term (investment
 * portfolio), so it stays.
 */

export interface ZhRule {
  id: string
  pattern: RegExp
  use: string
  why: string
}

/** Han ideographs (CJK Unified + Extension A + Compatibility). */
const HAN = '\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff'
const C = `[${HAN}]`

/** i18next / server placeholders that render as numbers. */
const NUM_PH = String.raw`\{\{?\s*(?:count|n|total|days|year|pct|percent|num|hours|minutes|seconds)(?:\s*,[^}]*)?\s*\}\}?`
/** Placeholders that hold a person or entity name (usually Chinese). */
const NAME_PH = String.raw`\{\{?\s*(?:actor|name|inviter|target|owner|assignee)\s*\}\}?`

const re = (src: string, flags = '') => new RegExp(src, flags)

export const ZH_BANNED: ZhRule[] = [
  {
    id: 'sla',
    pattern: /SLA/,
    use: '办理时限 / 超时',
    why: 'OA register; SLA is IT-vendor jargon to a 董秘 or plant manager.',
  },
  {
    id: 'framework-pack',
    pattern: /框架包/,
    use: '披露框架',
    why: '“包” reads as a software bundle; issuers speak of disclosure frameworks.',
  },
  {
    id: 'workspace',
    pattern: /工作区/,
    use: '组织 / 报告期 / 鉴证查阅',
    why: 'The tenant is the organisation; 工作区 is a SaaS/IDE term.',
  },
  { id: 'inspector', pattern: /检查器/, use: '详情', why: '检查器 is developer-tool vocabulary.' },
  {
    id: 'data-pipeline',
    pattern: /数据来源管道|数据管道|数据湖/,
    use: '数据来源 / 数据接入',
    why: 'Engineering jargon; users care where data comes from.',
  },
  {
    id: 'tenant-admin',
    // Only the team that runs the Nexus deployment may be called 平台管理员 (aiReport deployment notice).
    pattern: /平台管理员(?!（负责运维)/,
    use: '组织管理员 (tenant admin) · 单位管理员 (unit admin)',
    why: '平台管理员 reads as Nexus staff; the tenant role platform_admin is the organisation administrator.',
  },
  { id: 'residency', pattern: /驻留/, use: '数据存储地域', why: '驻留 is a literal calque of “residency”.' },
  {
    id: 'grid-ef',
    pattern: /电网排放因子/,
    use: '电力二氧化碳排放因子（境外如：泰国电力排放因子）',
    why: 'MEE publishes 电力二氧化碳排放因子; “grid EF” is a calque.',
  },
  {
    id: 'fiscal-year',
    pattern: /财年|FY/,
    use: '{{year}} 年度 · 会计年度 · 新年度',
    why: 'Mainland issuers report by calendar year; 财年/FY is HK/US usage.',
  },
  {
    id: 'exec-summary',
    pattern: /执行摘要/,
    use: '报告摘要 / 管理层摘要',
    why: '执行摘要 is a literal calque of “executive summary”.',
  },
  { id: 'business-unit', pattern: /业务单元/, use: '二级单位', why: 'SOE/group structure is expressed as 二级单位.' },
  { id: 'social-commitment', pattern: /社会承诺/, use: '社会责任', why: 'The established concept is 社会责任.' },
  { id: 'trust-layer', pattern: /可信层/, use: '数据可信 / 存证核验', why: '可信层 is architecture jargon.' },
  {
    id: 'blocking',
    pattern: /阻塞|阻断性/,
    use: '待处理问题',
    why: '阻塞 is engineering vocabulary (thread blocking).',
  },
  {
    id: 'group-bot',
    pattern: /群机器人/,
    use: '应用消息 / 工作通知',
    why: 'Enterprise notices go through app messages; only real group webhooks may say 群机器人.',
  },
  {
    id: 'hk-stakeholder',
    pattern: /持份者/,
    use: '利益相关方',
    why: '持份者 is Hong Kong usage; mainland 指引 uses 利益相关方.',
  },
  { id: 'corner-quotes', pattern: /[「」]/, use: '“”', why: 'GB/T 15834: mainland text uses “” quotation marks.' },
  {
    id: 'ad-law-absolute',
    pattern: /赋能|颠覆|极致|全方位|一站式|行业领先|业界领先|最先进|最佳|顶级|首创|国家级/,
    use: 'state the fact (e.g. 匹配度最高, 质量最高)',
    why: '《广告法》 absolute terms; also marketing tone in a compliance tool.',
  },
  { id: 'stakeholder', pattern: /利益相关者/, use: '利益相关方', why: '指引 and HKEX Chinese use 利益相关方.' },
  {
    id: 'evidence',
    pattern: /(?<!佐|审计|鉴证)证据/,
    use: '佐证材料',
    why: '证据 reads as legal evidence; 审计证据/鉴证证据 are correct assurance terms.',
  },
  { id: 'inbox', pattern: /收件箱/, use: '消息中心', why: 'OA products call it 消息中心.' },
  { id: 'command-center', pattern: /指挥中心/, use: '工作台', why: '指挥中心 is military/emergency vocabulary.' },
  {
    id: 'engine-studio',
    pattern: /引擎|工作室/,
    use: 'describe the function (异常检测 / AI 撰写助手)',
    why: 'Product-marketing nouns that do not say what the feature does.',
  },
  { id: 'metric-index', pattern: /指标索引/, use: '对标索引表', why: 'Reports carry a 对标索引表 (content index).' },
  {
    id: 'governance-report',
    pattern: /治理报告/,
    use: '环境、社会及管治报告',
    why: 'HKEX title is 环境、社会及管治报告.',
  },
  { id: 'lca', pattern: /生命周期评估/, use: '生命周期评价', why: 'GB/T 24040 uses 生命周期评价.' },
  {
    id: 'scope-chinese-numeral',
    // `范围一、二、三` quoting MOF text and `合并范围一致` are not hits.
    pattern: /范围[一二三](?![、致])/,
    use: '范围1 / 范围2 / 范围3 (范围1 排放, 范围3 类别 15)',
    why: 'The 指引 writes scopes with Arabic numerals.',
  },
]

export const ZH_TYPOGRAPHY: ZhRule[] = [
  {
    id: 'cjk-halfwidth-punct',
    // , : ; ! ? touching (optionally via one space) a Han character. Times
    // (10:30), URLs (https://) and ASCII-only fragments have no Han neighbour.
    pattern: re(`${C} ?[,:;!?]|[,:;!?] ?${C}`),
    use: '，：；！？',
    why: 'GB/T 15834: Chinese text uses full-width punctuation.',
  },
  {
    id: 'cjk-halfwidth-parens',
    // Flags ASCII parentheses that wrap Han text, or that touch Han text with
    // no space. A group holding only one placeholder, e.g. `待办({{count}})`,
    // is not flagged: it renders as a bare number/code next to the label.
    pattern: re(
      String.raw`\([^()]*${C}[^()]*\)` +
        String.raw`|${C}\((?!\{\{[^{}]+\}\}\))` +
        String.raw`|(?<!\(\{\{[^{}]+\}\})\)${C}`,
    ),
    use: '（）',
    why: 'GB/T 15834: parentheses in Chinese text are full-width.',
  },
  {
    id: 'cjk-ascii-ellipsis',
    pattern: re(`${C} ?\\.\\.\\.`),
    use: '……',
    why: 'GB/T 15834: the Chinese ellipsis is ……',
  },
  {
    id: 'cjk-latin-spacing',
    // A half-width space separates Han from Latin letters, digits and numeric
    // placeholders (`2026 年`, `GRI 305`, `AI 撰写`, `{{count}} 条`).
    // Built-in exceptions: scope names 范围1/2/3, and filing numbers
    // 京ICP备12345678号 / 沪ICP证…号 / 沪公网安备…号.
    pattern: re(
      `${C}(?<!范围)(?<!ICP[备证]|公网安备)(?!ICP[备证])[A-Za-z0-9]` +
        `|[A-Za-z0-9](?<!ICP)(?<!(?:ICP[备证]|公网安备)[0-9]+)${C}` +
        `|${C}(?<!范围)${NUM_PH}` +
        `|${NUM_PH}${C}`,
    ),
    use: '一个半角空格（2026 年 · GRI 305 · AI 撰写 · 范围1 排放）',
    why: 'House style (mainland disclosure practice): Han and Latin/digits are separated by a space.',
  },
  {
    id: 'cjk-name-placeholder-space',
    pattern: re(`${C} ${NAME_PH}|${NAME_PH} ${C}`),
    use: '选择{{name}}的全部指派',
    why: 'Names are usually Chinese; a space between Chinese words is wrong.',
  },
  {
    id: 'cjk-space-before-fullwidth',
    pattern: /[  ][（，。：；！？、）]|[（，。：；！？、）][  ]/,
    use: 'no space around full-width punctuation',
    why: 'Full-width punctuation already carries its own spacing.',
  },
]

export interface ZhLeaf {
  path: string
  text: string
}

/** Flatten nested objects/arrays to their string leaves. */
export function zhLeaves(value: unknown, path: string): ZhLeaf[] {
  if (typeof value === 'string') return [{ path, text: value }]
  if (Array.isArray(value)) return value.flatMap((v, i) => zhLeaves(v, `${path}[${i}]`))
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => zhLeaves(v, path ? `${path}.${k}` : k))
  }
  return []
}
