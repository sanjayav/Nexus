/**
 * GRI Standards — neutral disclosure catalogue (framework_id = 'gri').
 *
 * Structure only: GRI 2 (General Disclosures 2021), GRI 3 (Material Topics
 * 2021) and the topic standards most groups report first — 302 Energy, 303
 * Water and Effluents, 305 Emissions, 306 Waste, 403 Occupational Health and
 * Safety, 404 Training and Education, 405 Diversity and Equal Opportunity.
 * One row per reportable requirement; codes follow the GRI disclosure numbers
 * (the column is called gri_code for every framework). No organisation data,
 * targets or historical values — a fresh tenant gets the questions, nothing else.
 *
 * Chinese wording follows the GRI Standards Simplified Chinese translation
 * conventions (直接（范围1）温室气体排放 …) and the terminology rules of the
 * China edition (二级单位 / 基地, 年度 — never 财年).
 *
 * Idempotent: upsert by (framework_id, gri_code, line_item) — existing rows get
 * their translations / section labels refreshed, nothing is duplicated.
 */
import type { Sql } from '../../../../server/platform/db.js'

type Role = 'AUTO' | 'FM' | 'SO' | 'TL'
type Mode = 'Manual' | 'Calculator' | 'Connector'

export interface GriItem {
  code: string
  lineItem: string
  lineItemZh: string
  unit: string | null
  scopeSplit?: string | null
  role?: Role
  mode?: Mode
}

interface GriStandard {
  section: string
  sectionZh: string
  disclosures: Array<{ code: string; title: string; titleZh: string; items: GriItem[] }>
}

const N = (code: string, lineItem: string, lineItemZh: string): GriItem => ({
  code,
  lineItem,
  lineItemZh,
  unit: null,
  role: 'SO',
  mode: 'Manual',
})
const Q = (
  code: string,
  lineItem: string,
  lineItemZh: string,
  unit: string,
  mode: Mode = 'Manual',
  scopeSplit: string | null = null,
): GriItem => ({ code, lineItem, lineItemZh, unit, role: 'FM', mode, scopeSplit })

export const GRI_STANDARDS: GriStandard[] = [
  {
    section: 'GRI 2: General Disclosures 2021',
    sectionZh: 'GRI 2：一般披露 2021',
    disclosures: [
      {
        code: '2-1',
        title: 'Organizational details',
        titleZh: '组织详细情况',
        items: [
          N('2-1', 'Legal name, nature of ownership and legal form', '法定名称、所有权性质及法律形式'),
          N('2-1', 'Location of headquarters and countries of operation', '总部所在地及运营所在国家'),
        ],
      },
      {
        code: '2-2',
        title: 'Entities included in sustainability reporting',
        titleZh: '纳入组织可持续发展报告的实体',
        items: [
          N(
            '2-2',
            'Entities included in sustainability reporting and consolidation approach',
            '纳入可持续发展报告的实体及合并方法',
          ),
        ],
      },
      {
        code: '2-3',
        title: 'Reporting period, frequency and contact point',
        titleZh: '报告期、报告频率和联系人',
        items: [
          N('2-3', 'Reporting period, frequency and publication date', '报告期、报告频率及发布日期'),
          N('2-3', 'Contact point for questions about the report', '报告相关问题联系人'),
        ],
      },
      {
        code: '2-4',
        title: 'Restatements of information',
        titleZh: '信息重述',
        items: [N('2-4', 'Restatements of information made from previous reporting periods', '对以往报告期信息的重述')],
      },
      {
        code: '2-5',
        title: 'External assurance',
        titleZh: '外部鉴证',
        items: [N('2-5', 'Policy and practice for seeking external assurance', '寻求外部鉴证的政策与做法')],
      },
      {
        code: '2-6',
        title: 'Activities, value chain and other business relationships',
        titleZh: '活动、价值链和其他业务关系',
        items: [N('2-6', 'Sectors, value chain and other business relationships', '所在行业、价值链及其他业务关系')],
      },
      {
        code: '2-7',
        title: 'Employees',
        titleZh: '员工',
        items: [
          Q('2-7', 'Total number of employees', '员工总数', 'headcount'),
          Q('2-7', 'Permanent employees', '长期员工人数', 'headcount'),
          Q('2-7', 'Temporary employees', '临时员工人数', 'headcount'),
        ],
      },
      {
        code: '2-8',
        title: 'Workers who are not employees',
        titleZh: '员工以外的工作者',
        items: [Q('2-8', 'Total number of workers who are not employees', '员工以外的工作者总数', 'headcount')],
      },
      {
        code: '2-9',
        title: 'Governance structure and composition',
        titleZh: '管治架构和组成',
        items: [
          N(
            '2-9',
            'Governance structure, including committees of the highest governance body',
            '管治架构，包括最高管治机构的各委员会',
          ),
        ],
      },
      {
        code: '2-10',
        title: 'Nomination and selection of the highest governance body',
        titleZh: '最高管治机构的提名和遴选',
        items: [
          N(
            '2-10',
            'Nomination and selection processes for the highest governance body',
            '最高管治机构的提名和遴选程序',
          ),
        ],
      },
      {
        code: '2-11',
        title: 'Chair of the highest governance body',
        titleZh: '最高管治机构的主席',
        items: [
          N(
            '2-11',
            'Whether the chair of the highest governance body is also a senior executive',
            '最高管治机构主席是否兼任高级管理人员',
          ),
        ],
      },
      {
        code: '2-12',
        title: 'Role of the highest governance body in overseeing the management of impacts',
        titleZh: '在监督影响管理方面，最高管治机构的作用',
        items: [
          N(
            '2-12',
            'Role of the highest governance body in overseeing the management of impacts',
            '最高管治机构在监督影响管理方面的作用',
          ),
        ],
      },
      {
        code: '2-13',
        title: 'Delegation of responsibility for managing impacts',
        titleZh: '为管理影响的责任授权',
        items: [N('2-13', 'Delegation of responsibility for managing impacts', '管理影响的责任授权')],
      },
      {
        code: '2-14',
        title: 'Role of the highest governance body in sustainability reporting',
        titleZh: '最高管治机构在可持续发展报告中的作用',
        items: [
          N(
            '2-14',
            'Role of the highest governance body in reviewing and approving reported information',
            '最高管治机构在审阅和批准报告信息方面的作用',
          ),
        ],
      },
      {
        code: '2-15',
        title: 'Conflicts of interest',
        titleZh: '利益冲突',
        items: [N('2-15', 'Processes to prevent and mitigate conflicts of interest', '防止和减轻利益冲突的程序')],
      },
      {
        code: '2-16',
        title: 'Communication of critical concerns',
        titleZh: '重要关切问题的沟通',
        items: [
          N(
            '2-16',
            'Communication of critical concerns to the highest governance body',
            '向最高管治机构沟通重要关切问题',
          ),
        ],
      },
      {
        code: '2-17',
        title: 'Collective knowledge of the highest governance body',
        titleZh: '最高管治机构的共同知识',
        items: [
          N(
            '2-17',
            'Measures to advance collective knowledge on sustainable development',
            '提升可持续发展共同知识的措施',
          ),
        ],
      },
      {
        code: '2-18',
        title: 'Evaluation of the performance of the highest governance body',
        titleZh: '对最高管治机构的绩效评估',
        items: [N('2-18', 'Evaluation of the performance of the highest governance body', '对最高管治机构的绩效评估')],
      },
      {
        code: '2-19',
        title: 'Remuneration policies',
        titleZh: '薪酬政策',
        items: [
          N(
            '2-19',
            'Remuneration policies for members of the highest governance body and senior executives',
            '最高管治机构成员及高级管理人员的薪酬政策',
          ),
        ],
      },
      {
        code: '2-20',
        title: 'Process to determine remuneration',
        titleZh: '确定薪酬的程序',
        items: [
          N(
            '2-20',
            'Process for designing remuneration policies and determining remuneration',
            '设计薪酬政策和确定薪酬的程序',
          ),
        ],
      },
      {
        code: '2-21',
        title: 'Annual total compensation ratio',
        titleZh: '年度总薪酬比率',
        items: [
          Q(
            '2-21',
            'Ratio of annual total compensation of the highest-paid individual to the median',
            '最高薪酬个人年度总薪酬与中位数之比',
            'ratio',
          ),
        ],
      },
      {
        code: '2-22',
        title: 'Statement on sustainable development strategy',
        titleZh: '关于可持续发展战略的声明',
        items: [
          N(
            '2-22',
            'Statement from the highest governance body or most senior executive on sustainable development strategy',
            '最高管治机构或最高级管理人员关于可持续发展战略的声明',
          ),
        ],
      },
      {
        code: '2-23',
        title: 'Policy commitments',
        titleZh: '政策承诺',
        items: [N('2-23', 'Policy commitments for responsible business conduct', '负责任商业行为的政策承诺')],
      },
      {
        code: '2-24',
        title: 'Embedding policy commitments',
        titleZh: '融合政策承诺',
        items: [
          N(
            '2-24',
            'How policy commitments are embedded throughout activities and business relationships',
            '如何将政策承诺融入各项活动和业务关系',
          ),
        ],
      },
      {
        code: '2-25',
        title: 'Processes to remediate negative impacts',
        titleZh: '补救负面影响的程序',
        items: [
          N('2-25', 'Processes to remediate negative impacts and grievance mechanisms', '补救负面影响的程序及申诉机制'),
        ],
      },
      {
        code: '2-26',
        title: 'Mechanisms for seeking advice and raising concerns',
        titleZh: '寻求建议和提出关切的机制',
        items: [
          N(
            '2-26',
            'Mechanisms for seeking advice and raising concerns about business conduct',
            '就商业行为寻求建议和提出关切的机制',
          ),
        ],
      },
      {
        code: '2-27',
        title: 'Compliance with laws and regulations',
        titleZh: '遵守法律法规',
        items: [
          Q(
            '2-27',
            'Significant instances of non-compliance with laws and regulations',
            '重大违反法律法规事件数量',
            'count',
          ),
          Q(
            '2-27',
            'Monetary value of fines for non-compliance paid during the reporting period',
            '报告期内因违规支付的罚款金额',
            'CNY',
          ),
        ],
      },
      {
        code: '2-28',
        title: 'Membership associations',
        titleZh: '协会成员资格',
        items: [N('2-28', 'Industry associations and other membership associations', '行业协会及其他成员组织')],
      },
      {
        code: '2-29',
        title: 'Approach to stakeholder engagement',
        titleZh: '利益相关方参与的方针',
        items: [N('2-29', 'Approach to engaging with stakeholders', '与利益相关方沟通的方针')],
      },
      {
        code: '2-30',
        title: 'Collective bargaining agreements',
        titleZh: '集体谈判协议',
        items: [
          Q(
            '2-30',
            'Percentage of total employees covered by collective bargaining agreements',
            '集体谈判协议覆盖的员工比例',
            '%',
          ),
        ],
      },
    ],
  },
  {
    section: 'GRI 3: Material Topics 2021',
    sectionZh: 'GRI 3：实质性议题 2021',
    disclosures: [
      {
        code: '3-1',
        title: 'Process to determine material topics',
        titleZh: '确定实质性议题的过程',
        items: [N('3-1', 'Process followed to determine material topics', '确定实质性议题所遵循的过程')],
      },
      {
        code: '3-2',
        title: 'List of material topics',
        titleZh: '实质性议题清单',
        items: [
          N(
            '3-2',
            'List of material topics and changes from the previous reporting period',
            '实质性议题清单及与上一报告期相比的变化',
          ),
        ],
      },
      {
        code: '3-3',
        title: 'Management of material topics',
        titleZh: '实质性议题的管理',
        items: [
          N(
            '3-3',
            'Management of each material topic: impacts, policies, actions and effectiveness',
            '各实质性议题的管理：影响、政策、行动及有效性',
          ),
        ],
      },
    ],
  },
  {
    section: 'GRI 302: Energy 2016',
    sectionZh: 'GRI 302：能源 2016',
    disclosures: [
      {
        code: '302-1',
        title: 'Energy consumption within the organization',
        titleZh: '组织内部的能源消耗量',
        items: [
          Q(
            '302-1',
            'Total fuel consumption from non-renewable sources',
            '不可再生能源燃料消耗总量',
            'GJ',
            'Calculator',
          ),
          Q('302-1', 'Total fuel consumption from renewable sources', '可再生能源燃料消耗总量', 'GJ', 'Calculator'),
          Q('302-1', 'Electricity consumption', '电力消耗量', 'MWh', 'Connector'),
          Q('302-1', 'Total energy consumption within the organization', '组织内部能源消耗总量', 'GJ', 'Calculator'),
        ],
      },
      {
        code: '302-2',
        title: 'Energy consumption outside of the organization',
        titleZh: '组织外部的能源消耗量',
        items: [Q('302-2', 'Energy consumption outside of the organization', '组织外部的能源消耗量', 'GJ')],
      },
      {
        code: '302-3',
        title: 'Energy intensity',
        titleZh: '能源强度',
        items: [Q('302-3', 'Energy intensity ratio', '能源强度比率', 'GJ/unit', 'Calculator')],
      },
      {
        code: '302-4',
        title: 'Reduction of energy consumption',
        titleZh: '减少能源消耗量',
        items: [
          Q(
            '302-4',
            'Reductions in energy consumption achieved as a direct result of conservation and efficiency initiatives',
            '节能和能效举措直接带来的能源消耗减少量',
            'GJ',
          ),
        ],
      },
      {
        code: '302-5',
        title: 'Reductions in energy requirements of products and services',
        titleZh: '产品和服务能源需求的降低',
        items: [
          Q(
            '302-5',
            'Reductions in energy requirements of sold products and services',
            '所售产品和服务能源需求的降低量',
            'GJ',
          ),
        ],
      },
    ],
  },
  {
    section: 'GRI 303: Water and Effluents 2018',
    sectionZh: 'GRI 303：水资源和污水 2018',
    disclosures: [
      {
        code: '303-1',
        title: 'Interactions with water as a shared resource',
        titleZh: '组织与水（作为共有资源）的相互影响',
        items: [
          N(
            '303-1',
            'Interactions with water as a shared resource and how water-related impacts are addressed',
            '与水（作为共有资源）的相互影响及应对方式',
          ),
        ],
      },
      {
        code: '303-2',
        title: 'Management of water discharge-related impacts',
        titleZh: '管理与排水相关的影响',
        items: [N('303-2', 'Minimum standards set for the quality of effluent discharge', '排水水质的最低标准')],
      },
      {
        code: '303-3',
        title: 'Water withdrawal',
        titleZh: '取水',
        items: [
          Q('303-3', 'Total water withdrawal', '取水总量', 'ML', 'Connector'),
          Q('303-3', 'Total water withdrawal from areas with water stress', '来自水资源紧张地区的取水总量', 'ML'),
        ],
      },
      {
        code: '303-4',
        title: 'Water discharge',
        titleZh: '排水',
        items: [Q('303-4', 'Total water discharge', '排水总量', 'ML')],
      },
      {
        code: '303-5',
        title: 'Water consumption',
        titleZh: '耗水',
        items: [Q('303-5', 'Total water consumption', '耗水总量', 'ML', 'Calculator')],
      },
    ],
  },
  {
    section: 'GRI 305: Emissions 2016',
    sectionZh: 'GRI 305：排放 2016',
    disclosures: [
      {
        code: '305-1',
        title: 'Direct (Scope 1) GHG emissions',
        titleZh: '直接（范围1）温室气体排放',
        items: [
          Q('305-1', 'Total direct (Scope 1) GHG emissions', '直接（范围1）温室气体排放总量', 'tCO2e', 'Calculator'),
          Q('305-1', 'Biogenic CO2 emissions', '生物源二氧化碳排放量', 'tCO2e', 'Calculator'),
        ],
      },
      {
        code: '305-2',
        title: 'Energy indirect (Scope 2) GHG emissions',
        titleZh: '能源间接（范围2）温室气体排放',
        items: [
          Q(
            '305-2',
            'Gross location-based energy indirect (Scope 2) GHG emissions',
            '基于位置的能源间接（范围2）温室气体排放总量',
            'tCO2e',
            'Calculator',
            'location',
          ),
          Q(
            '305-2',
            'Gross market-based energy indirect (Scope 2) GHG emissions',
            '基于市场的能源间接（范围2）温室气体排放总量',
            'tCO2e',
            'Calculator',
            'market',
          ),
        ],
      },
      {
        code: '305-3',
        title: 'Other indirect (Scope 3) GHG emissions',
        titleZh: '其他间接（范围3）温室气体排放',
        items: [
          Q(
            '305-3',
            'Gross other indirect (Scope 3) GHG emissions',
            '其他间接（范围3）温室气体排放总量',
            'tCO2e',
            'Calculator',
          ),
        ],
      },
      {
        code: '305-4',
        title: 'GHG emissions intensity',
        titleZh: '温室气体排放强度',
        items: [Q('305-4', 'GHG emissions intensity ratio', '温室气体排放强度比率', 'tCO2e/unit', 'Calculator')],
      },
      {
        code: '305-5',
        title: 'Reduction of GHG emissions',
        titleZh: '温室气体减排量',
        items: [
          Q(
            '305-5',
            'GHG emissions reduced as a direct result of reduction initiatives',
            '减排举措直接带来的温室气体减排量',
            'tCO2e',
          ),
        ],
      },
      {
        code: '305-6',
        title: 'Emissions of ozone-depleting substances (ODS)',
        titleZh: '臭氧消耗物质（ODS）的排放',
        items: [
          Q(
            '305-6',
            'Production, imports and exports of ozone-depleting substances',
            '臭氧消耗物质的生产、进口和出口量',
            't CFC-11e',
          ),
        ],
      },
      {
        code: '305-7',
        title: 'Nitrogen oxides (NOx), sulfur oxides (SOx), and other significant air emissions',
        titleZh: '氮氧化物（NOx）、硫氧化物（SOx）和其他重大气体排放',
        items: [
          Q('305-7', 'NOx emissions', '氮氧化物排放量', 't'),
          Q('305-7', 'SOx emissions', '硫氧化物排放量', 't'),
          Q('305-7', 'Particulate matter (PM) emissions', '颗粒物排放量', 't'),
        ],
      },
    ],
  },
  {
    section: 'GRI 306: Waste 2020',
    sectionZh: 'GRI 306：废弃物 2020',
    disclosures: [
      {
        code: '306-1',
        title: 'Waste generation and significant waste-related impacts',
        titleZh: '废弃物的产生及废弃物相关重大影响',
        items: [
          N('306-1', 'Significant actual and potential waste-related impacts', '与废弃物相关的重大实际和潜在影响'),
        ],
      },
      {
        code: '306-2',
        title: 'Management of significant waste-related impacts',
        titleZh: '废弃物相关重大影响的管理',
        items: [
          N(
            '306-2',
            'Actions taken to prevent waste generation and manage significant impacts',
            '为防止产生废弃物及管理重大影响所采取的行动',
          ),
        ],
      },
      {
        code: '306-3',
        title: 'Waste generated',
        titleZh: '产生的废弃物',
        items: [
          Q('306-3', 'Total waste generated', '产生的废弃物总量', 't'),
          Q('306-3', 'Hazardous waste generated', '产生的危险废弃物量', 't'),
        ],
      },
      {
        code: '306-4',
        title: 'Waste diverted from disposal',
        titleZh: '从处置中转移的废弃物',
        items: [Q('306-4', 'Total waste diverted from disposal', '从处置中转移的废弃物总量', 't')],
      },
      {
        code: '306-5',
        title: 'Waste directed to disposal',
        titleZh: '进入处置的废弃物',
        items: [Q('306-5', 'Total waste directed to disposal', '进入处置的废弃物总量', 't')],
      },
    ],
  },
  {
    section: 'GRI 403: Occupational Health and Safety 2018',
    sectionZh: 'GRI 403：职业健康与安全 2018',
    disclosures: [
      {
        code: '403-1',
        title: 'Occupational health and safety management system',
        titleZh: '职业健康安全管理体系',
        items: [
          N('403-1', 'Occupational health and safety management system in place', '已实施的职业健康安全管理体系'),
        ],
      },
      {
        code: '403-2',
        title: 'Hazard identification, risk assessment, and incident investigation',
        titleZh: '危害识别、风险评估和事故调查',
        items: [
          N(
            '403-2',
            'Processes for hazard identification, risk assessment and incident investigation',
            '危害识别、风险评估和事故调查的程序',
          ),
        ],
      },
      {
        code: '403-3',
        title: 'Occupational health services',
        titleZh: '职业健康服务',
        items: [N('403-3', 'Occupational health services provided to workers', '为工作者提供的职业健康服务')],
      },
      {
        code: '403-4',
        title: 'Worker participation, consultation, and communication on occupational health and safety',
        titleZh: '职业健康安全事务：工作者的参与、意见征询和沟通',
        items: [
          N(
            '403-4',
            'Worker participation, consultation and communication on occupational health and safety',
            '工作者在职业健康安全方面的参与、意见征询和沟通',
          ),
        ],
      },
      {
        code: '403-5',
        title: 'Worker training on occupational health and safety',
        titleZh: '工作者职业健康安全培训',
        items: [
          N('403-5', 'Occupational health and safety training provided to workers', '为工作者提供的职业健康安全培训'),
        ],
      },
      {
        code: '403-6',
        title: 'Promotion of worker health',
        titleZh: '促进工作者健康',
        items: [N('403-6', 'Programmes to promote worker health', '促进工作者健康的项目')],
      },
      {
        code: '403-7',
        title:
          'Prevention and mitigation of occupational health and safety impacts directly linked by business relationships',
        titleZh: '预防和减轻与商业关系直接相关的职业健康安全影响',
        items: [
          N(
            '403-7',
            'Approach to preventing and mitigating OHS impacts linked by business relationships',
            '预防和减轻与商业关系相关的职业健康安全影响的方针',
          ),
        ],
      },
      {
        code: '403-8',
        title: 'Workers covered by an occupational health and safety management system',
        titleZh: '职业健康安全管理体系覆盖的工作者',
        items: [
          Q(
            '403-8',
            'Percentage of workers covered by an occupational health and safety management system',
            '职业健康安全管理体系覆盖的工作者比例',
            '%',
          ),
        ],
      },
      {
        code: '403-9',
        title: 'Work-related injuries',
        titleZh: '工伤',
        items: [
          Q('403-9', 'Fatalities as a result of work-related injury', '因工伤导致的死亡人数', 'count'),
          Q(
            '403-9',
            'High-consequence work-related injuries (excluding fatalities)',
            '严重后果工伤人数（不包括死亡）',
            'count',
          ),
          Q('403-9', 'Recordable work-related injuries', '可记录工伤人数', 'count'),
          Q('403-9', 'Lost-time injury frequency rate', '损失工时工伤率', 'per 1,000,000 hours', 'Calculator'),
        ],
      },
      {
        code: '403-10',
        title: 'Work-related ill health',
        titleZh: '工作相关的健康问题',
        items: [Q('403-10', 'Cases of recordable work-related ill health', '可记录的工作相关健康问题案例数', 'count')],
      },
    ],
  },
  {
    section: 'GRI 404: Training and Education 2016',
    sectionZh: 'GRI 404：培训与教育 2016',
    disclosures: [
      {
        code: '404-1',
        title: 'Average hours of training per year per employee',
        titleZh: '每名员工每年接受培训的平均小时数',
        items: [Q('404-1', 'Average hours of training per employee', '每名员工平均培训小时数', 'hours', 'Calculator')],
      },
      {
        code: '404-2',
        title: 'Programs for upgrading employee skills and transition assistance programs',
        titleZh: '员工技能提升方案和过渡援助方案',
        items: [
          N(
            '404-2',
            'Programmes for upgrading employee skills and transition assistance',
            '员工技能提升及过渡援助方案',
          ),
        ],
      },
      {
        code: '404-3',
        title: 'Percentage of employees receiving regular performance and career development reviews',
        titleZh: '定期接受绩效和职业发展考核的员工百分比',
        items: [
          Q(
            '404-3',
            'Percentage of employees receiving regular performance and career development reviews',
            '定期接受绩效和职业发展考核的员工比例',
            '%',
          ),
        ],
      },
    ],
  },
  {
    section: 'GRI 405: Diversity and Equal Opportunity 2016',
    sectionZh: 'GRI 405：多元化与平等机会 2016',
    disclosures: [
      {
        code: '405-1',
        title: 'Diversity of governance bodies and employees',
        titleZh: '管治机构与员工的多元化',
        items: [
          Q('405-1', 'Percentage of women in governance bodies', '管治机构中女性比例', '%'),
          Q('405-1', 'Percentage of women among employees', '员工中女性比例', '%'),
        ],
      },
      {
        code: '405-2',
        title: 'Ratio of basic salary and remuneration of women to men',
        titleZh: '男女基本工资和报酬的比例',
        items: [
          Q('405-2', 'Ratio of basic salary and remuneration of women to men', '女性与男性基本工资和报酬之比', 'ratio'),
        ],
      },
    ],
  },
]

export const GRI_FRAMEWORK_ID = 'gri'

export interface GriRow {
  section: string
  sectionZh: string
  subsection: string
  subsectionZh: string
  code: string
  lineItem: string
  lineItemZh: string
  unit: string | null
  scopeSplit: string | null
  role: Role
  mode: Mode
}

export const GRI_ITEMS: GriRow[] = GRI_STANDARDS.flatMap((std) =>
  std.disclosures.flatMap((d) =>
    d.items.map((it) => ({
      section: std.section,
      sectionZh: std.sectionZh,
      subsection: `${d.code} ${d.title}`,
      subsectionZh: `${d.code} ${d.titleZh}`,
      code: it.code,
      lineItem: it.lineItem,
      lineItemZh: it.lineItemZh,
      unit: it.unit,
      scopeSplit: it.scopeSplit ?? null,
      role: it.role ?? 'SO',
      mode: it.mode ?? 'Manual',
    })),
  ),
)

export async function seedGRI(sql: Sql): Promise<{ items: number }> {
  await sql.transaction((txn) =>
    GRI_ITEMS.map(
      (it) => txn`
    WITH upd AS (
      UPDATE questionnaire_item SET
        section = ${it.section}::text, section_zh = ${it.sectionZh}::text,
        subsection = ${it.subsection}::text, subsection_zh = ${it.subsectionZh}::text,
        line_item_zh = ${it.lineItemZh}::text, unit = ${it.unit}::text
      WHERE framework_id = ${GRI_FRAMEWORK_ID}::text AND gri_code = ${it.code}::text AND line_item = ${it.lineItem}::text
      RETURNING id
    )
    INSERT INTO questionnaire_item
      (framework_id, section, section_zh, subsection, subsection_zh, gri_code, line_item, line_item_zh,
       unit, scope_split, has_target, requires_coverage, default_workflow_role, entry_mode_default,
       footnote_refs, reporting_scope)
    SELECT ${GRI_FRAMEWORK_ID}::text, ${it.section}::text, ${it.sectionZh}::text, ${it.subsection}::text,
           ${it.subsectionZh}::text, ${it.code}::text, ${it.lineItem}::text, ${it.lineItemZh}::text,
           ${it.unit}::text, ${it.scopeSplit}::text, false, false, ${it.role}::text, ${it.mode}::text,
           '[]'::jsonb, 'group'
    WHERE NOT EXISTS (SELECT 1 FROM upd)
      AND NOT EXISTS (
        SELECT 1 FROM questionnaire_item q
        WHERE q.gri_code = ${it.code}::text AND q.line_item = ${it.lineItem}::text
          AND q.scope_split IS NOT DISTINCT FROM ${it.scopeSplit}::text AND q.reporting_scope = 'group'
      )
  `,
    ),
  )
  return { items: GRI_ITEMS.length }
}
