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
  // ── Redesign v2 glossary: one word per concept (spec §4) ────────────────
  {
    id: 'queue',
    pattern: /队列/,
    use: '待办 / 待审核 / 待审批',
    why: '队列 is engineering vocabulary; OA products list 待办 and 已办.',
  },
  {
    id: 'workflow-word',
    pattern: /工作流/,
    use: '流程 / 填报进度',
    why: '工作流 is a BPM-vendor term; users say 流程.',
  },
  {
    id: 'approve-word',
    pattern: /批准/,
    use: '通过 / 审批 / 审批通过 / 签批',
    why: 'One approval vocabulary: 审核 (first level), 审批 (final), 签批 (board); the result is 已通过.',
  },
  {
    id: 'entity',
    // 法人实体 / 法人实体识别编码 (LEI) is the established legal term and stays.
    pattern: /(?<!法人)实体/,
    use: '单位 (报告主体 for the consolidated reporting entity)',
    why: '实体 is a calque of “entity”; group structures are 单位 / 二级单位 / 基地.',
  },
  { id: 'assign', pattern: /指派/, use: '分配 (noun: 填报任务)', why: 'One verb for assigning work: 分配.' },
  {
    id: 'data-point',
    pattern: /指标项|数据点/,
    use: '指标 (披露项 is the framework requirement)',
    why: 'A reported data point is a 指标; a framework requirement is a 披露项.',
  },
  {
    id: 'ai-full-name',
    pattern: /人工智能/,
    use: 'AI (AI 助手 · AI 撰写 · AI 提取)',
    why: 'Feature names use “AI”; only the statutory generated-content label spells out 人工智能.',
  },
  { id: 'reporting-cycle', pattern: /报告周期/, use: '报告期', why: 'One word for the reporting period: 报告期.' },
  { id: 'co2-subscript', pattern: /CO2/, use: 'CO₂ / tCO₂e', why: 'Units carry the subscript everywhere.' },
  { id: 'account', pattern: /账户/, use: '账号', why: 'A sign-in identity is a 账号; 账户 reads as a bank account.' },
  { id: 'here', pattern: /此处/, use: '这里', why: '此处 is written-document register; product copy says 这里.' },
  { id: 'connector', pattern: /连接器/, use: '数据接入', why: '连接器 is integration-vendor jargon.' },
  { id: 'hash', pattern: /哈希/, use: '内容指纹', why: 'Readers are 董秘 and assurance staff, not engineers.' },
  { id: 'anchor', pattern: /锚定/, use: '存证', why: 'Mainland trust services call on-chain anchoring 存证.' },
  {
    id: 'narrative',
    pattern: /叙述/,
    use: '定性披露',
    why: '叙述性披露 is a calque; the 指引 distinguishes 定量 and 定性披露.',
  },
  {
    id: 'audit-log',
    pattern: /审计日志/,
    use: '操作日志',
    why: 'Enterprise consoles call the activity trail 操作日志.',
  },
  {
    id: 'auditor',
    pattern: /审计师/,
    use: '鉴证人员 / 鉴证机构',
    why: 'ESG reports are assured (鉴证), not audited; the role is 鉴证人员.',
  },
  {
    id: 'mfa',
    pattern: /多因素|双因素|双重认证|MFA/,
    use: '两步验证',
    why: 'Mainland products call it 两步验证.',
  },
  { id: 'dashboard', pattern: /仪表盘/, use: '工作台 / 看板', why: 'The landing page is the 工作台.' },
  {
    id: 'legacy-roles',
    pattern: /设施经理|可持续发展官|工厂经理|子公司负责人|站点负责人/,
    use: '基地负责人 · 二级单位负责人 · 集团可持续发展负责人',
    why: 'Role names from the retired demo; the system roles are the source of truth.',
  },
  { id: 'plant', pattern: /工厂/, use: '基地', why: 'A reporting site is a 基地.' },
  { id: 'informal-you', pattern: /你/, use: '您', why: 'Enterprise register addresses the user as 您.' },
  {
    id: 'opens-with-cannot',
    pattern: /^无法/,
    use: '“X 失败，请重试” / “暂时无法 X”',
    why: 'Opening with 无法 is the mark of translated error copy.',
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
  {
    id: 'single-em-dash',
    // A lone “—” inside a sentence. “——” (the Chinese dash) and a bare “—”
    // used as an empty-value placeholder are not hits.
    pattern: /^(?!—$)[^]*?(?<!—)—(?!—)/,
    use: '： or ， (metadata: ·)',
    why: 'A single em dash is English punctuation; GB/T 15834 uses —— and product copy prefers ： or ，.',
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
