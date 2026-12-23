/**
 * The demo organisations' identity — ONE place.
 *
 * Every demo workspace is a fictional Aeiforo entity (Aeiforo is the company
 * that makes Nexus). No real company, bank, auditor, utility or industrial
 * estate may appear in demo content: `src/test/unit/demo-brand-guard.test.ts`
 * fails on the retired names and on the real names found so far.
 *
 *   Aeiforo Group                 global, English, the read-only public demo
 *   Aeiforo（中国）控股集团         mainland China (market `cn`, zh UI, phone sign-in,
 *                                 CN frameworks); written "Aeiforo China Holdings
 *                                 Group" in English
 *   Aeiforo Labs / Aeiforo Ventures  the two local self-serve trial examples
 *
 * The seeds read these constants; `rebrand.ts` brings a database seeded under
 * the retired names to them.
 */

export const GLOBAL_DEMO = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Aeiforo Group',
  slug: 'aeiforo-group',
  legalName: 'Aeiforo Group Ltd',
  /** Shown instead of `name` / `legalName` where the product reads the Chinese pair (organisations.name_zh, legal_name_zh). */
  nameZh: 'Aeiforo 集团',
  legalNameZh: 'Aeiforo 集团有限公司',
  industry: 'Chemicals & advanced materials',
  country: 'GB',
} as const

export const CN_DEMO = {
  id: '00000000-0000-0000-0000-0000000c0001',
  /** English pair (organisations.name, legal_name) and Chinese pair (name_zh, legal_name_zh): never both in one string. */
  name: 'Aeiforo China Holdings Group',
  legalName: 'Aeiforo China Holdings Group Co., Ltd.',
  nameZh: 'Aeiforo（中国）控股集团',
  legalNameZh: 'Aeiforo（中国）控股集团股份有限公司',
  /** Short form used inside unit names and prose: 「Aeiforo 新材料」. */
  short: 'Aeiforo',
  slug: 'aeiforo-cn-demo',
  /** Sign-in domain of every mainland demo user (reserved TLD, never deliverable). */
  domain: 'aeiforo-cn.example',
  website: 'https://aeiforo-cn.example',
  headquarters: '中国上海',
  /** The mainland demo's own content is Chinese throughout (its working language). */
  industry: '新能源与先进制造',
  /** Fictional 统一社会信用代码 (check character per GB 32100-2015). */
  uscc: '91310000MA1FL4CT3U',
  /** Fictional codes in ranges the exchanges have not issued to listed equities. */
  stockCodeA: '609001',
  stockCodeH: '04999',
} as const

export const TRIAL_DEMO = {
  active: {
    orgId: '00000000-0000-0000-0000-0000000d0001',
    name: 'Aeiforo Labs',
    slug: 'aeiforo-labs-demo',
    email: 'trial@aeiforo-labs.example',
  },
  expired: {
    orgId: '00000000-0000-0000-0000-0000000e0001',
    name: 'Aeiforo Ventures',
    slug: 'aeiforo-ventures-demo',
    email: 'expired@aeiforo-ventures.example',
  },
} as const

/** Entity tree of Aeiforo Group, by fixed id (db/seeds/demo/org-structure.ts). */
export const GLOBAL_ENTITIES = [
  {
    id: '00000000-0000-0000-0000-00000000e001',
    parent: null,
    type: 'group',
    name: 'Aeiforo Group',
    code: 'AFG',
    country: 'United Kingdom',
    equity: null,
    industry: GLOBAL_DEMO.industry,
  },
  {
    id: '00000000-0000-0000-0000-00000000e010',
    parent: '00000000-0000-0000-0000-00000000e001',
    type: 'business_unit',
    name: 'Aeiforo Materials',
    code: 'MAT',
    country: 'United Kingdom',
    equity: null,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e011',
    parent: '00000000-0000-0000-0000-00000000e001',
    type: 'business_unit',
    name: 'Aeiforo Polymers',
    code: 'POLY',
    country: 'United Kingdom',
    equity: null,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e020',
    parent: '00000000-0000-0000-0000-00000000e010',
    type: 'subsidiary',
    name: 'Aeiforo Materials UK',
    code: 'AFM-UK',
    country: 'United Kingdom',
    equity: 100,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e021',
    parent: '00000000-0000-0000-0000-00000000e010',
    type: 'subsidiary',
    name: 'Aeiforo Materials International',
    code: 'AFM-INT',
    country: 'Netherlands',
    equity: 80,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e022',
    parent: '00000000-0000-0000-0000-00000000e011',
    type: 'subsidiary',
    name: 'Aeiforo Polymers Ltd',
    code: 'AFP',
    country: 'United Kingdom',
    equity: 100,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e030',
    parent: '00000000-0000-0000-0000-00000000e020',
    type: 'plant',
    name: 'Aeiforo Northern Plant',
    code: 'AF-NORTH',
    country: 'United Kingdom',
    equity: null,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e031',
    parent: '00000000-0000-0000-0000-00000000e020',
    type: 'plant',
    name: 'Aeiforo Eastern Plant',
    code: 'AF-EAST',
    country: 'United Kingdom',
    equity: null,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e032',
    parent: '00000000-0000-0000-0000-00000000e021',
    type: 'plant',
    name: 'Aeiforo Harbour Terminal',
    code: 'AF-HARBOUR',
    country: 'Netherlands',
    equity: null,
    industry: null,
  },
  {
    id: '00000000-0000-0000-0000-00000000e033',
    parent: '00000000-0000-0000-0000-00000000e022',
    type: 'plant',
    name: 'Aeiforo Western Plant',
    code: 'AF-WEST',
    country: 'United Kingdom',
    equity: null,
    industry: null,
  },
] as const

const CN_E = (n: string) => `00000000-0000-0000-0000-0000000ce0${n}`
const cnUnit = (unit: string, place: string) => `${CN_DEMO.short} ${unit}（${place}）`

/** Entity tree of Aeiforo（中国）控股集团, by fixed id (db/seeds/demo/cn-org.ts). */
export const CN_ENTITIES = [
  {
    id: CN_E('01'),
    parent: null,
    type: 'group',
    name: CN_DEMO.legalNameZh,
    code: 'AFCN',
    equity: null,
    industry: CN_DEMO.industry,
  },
  {
    id: CN_E('10'),
    parent: CN_E('01'),
    type: 'subsidiary',
    name: cnUnit('光伏科技', '江苏盐城'),
    code: 'AF-PV',
    equity: 100,
    industry: '光伏电池及组件',
  },
  {
    id: CN_E('11'),
    parent: CN_E('01'),
    type: 'subsidiary',
    name: cnUnit('风电', '内蒙古乌兰察布'),
    code: 'AF-WIND',
    equity: 100,
    industry: '风力发电',
  },
  {
    id: CN_E('12'),
    parent: CN_E('01'),
    type: 'subsidiary',
    name: cnUnit('储能', '广东肇庆'),
    code: 'AF-ESS',
    equity: 100,
    industry: '电化学储能系统',
  },
  {
    id: CN_E('13'),
    parent: CN_E('01'),
    type: 'subsidiary',
    name: cnUnit('智造', '安徽合肥'),
    code: 'AF-MFG',
    equity: 100,
    industry: '电力电子与智能制造',
  },
  {
    id: CN_E('14'),
    parent: CN_E('01'),
    type: 'subsidiary',
    name: cnUnit('新材料', '四川宜宾'),
    code: 'AF-MAT',
    equity: 70,
    industry: '电池正极材料',
  },
  {
    id: CN_E('20'),
    parent: CN_E('10'),
    type: 'plant',
    name: '盐城光伏电池组件基地',
    code: 'YC-PV',
    equity: null,
    industry: null,
  },
  {
    id: CN_E('21'),
    parent: CN_E('11'),
    type: 'plant',
    name: '乌兰察布风电场及升压站',
    code: 'WLCB-WF',
    equity: null,
    industry: null,
  },
  {
    id: CN_E('22'),
    parent: CN_E('12'),
    type: 'plant',
    name: '肇庆储能电池基地',
    code: 'ZQ-ESS',
    equity: null,
    industry: null,
  },
  {
    id: CN_E('23'),
    parent: CN_E('13'),
    type: 'plant',
    name: '合肥智能制造基地',
    code: 'HF-MFG',
    equity: null,
    industry: null,
  },
  {
    id: CN_E('24'),
    parent: CN_E('14'),
    type: 'plant',
    name: '宜宾正极材料基地',
    code: 'YB-CAM',
    equity: null,
    industry: null,
  },
] as const

/**
 * The eight facilities of Aeiforo Group: neutral names, on invented plots in
 * the north-east of England (no real industrial estate or operator site).
 */
export const GLOBAL_FACILITIES = [
  [
    '00000000-0000-0000-0000-f00000000001',
    'Refinery Alpha',
    'F-ALPHA',
    'Industrial Zone A',
    'refinery',
    54.61,
    -1.21,
    185000,
  ],
  [
    '00000000-0000-0000-0000-f00000000002',
    'Olefins Plant Beta',
    'F-BETA',
    'Industrial Zone B',
    'olefins',
    54.59,
    -1.14,
    320000,
  ],
  [
    '00000000-0000-0000-0000-f00000000003',
    'Aromatics Complex Gamma',
    'F-GAMMA',
    'Industrial Zone B',
    'aromatics',
    54.58,
    -1.13,
    210000,
  ],
  [
    '00000000-0000-0000-0000-f00000000004',
    'Polymers Plant Delta',
    'F-DELTA',
    'Industrial Zone B',
    'polymers',
    54.6,
    -1.12,
    160000,
  ],
  [
    '00000000-0000-0000-0000-f00000000005',
    'Logistics Terminal Epsilon',
    'F-EPSILON',
    'Industrial Zone C',
    'logistics',
    54.63,
    -1.16,
    0,
  ],
  [
    '00000000-0000-0000-0000-f00000000006',
    'Green Chem Plant Zeta',
    'F-ZETA',
    'Industrial Zone D',
    'green_chem',
    54.56,
    -1.28,
    45000,
  ],
  [
    '00000000-0000-0000-0000-f00000000007',
    'Bioplastics R&D Center',
    'F-BIO',
    'Industrial Zone B',
    'green_chem',
    54.57,
    -1.15,
    12000,
  ],
  [
    '00000000-0000-0000-0000-f00000000008',
    'Utilities & Power Eta',
    'F-ETA',
    'Industrial Zone B',
    'utilities',
    54.59,
    -1.12,
    0,
  ],
] as const
