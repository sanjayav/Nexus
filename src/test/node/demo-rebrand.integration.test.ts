/**
 * Renaming the demo workspaces of an existing database (db/seeds/demo/rebrand.ts)
 * on a throwaway Postgres.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 *
 * The database is seeded with today's demo, then put back under the retired
 * names (organisation rows, entity tree, sign-in emails, narratives, a
 * notification, a comment, an evidence file, an audit entry), next to a
 * customer organisation whose own content happens to contain the same words.
 *
 * Covers: a new seed needs no rename; the dry run counts and writes nothing;
 * apply renames everything in scope in one transaction and a second pass finds
 * nothing; the customer organisation is byte-for-byte unchanged; audit rows
 * and storage paths are reported, not rewritten; an organisation that has a
 * demo id but is not the demo is left alone; a sign-in email that is already
 * taken blocks the change; every table of the schema is classified.
 */
import { it, expect, beforeAll, afterAll, vi } from 'vitest'
import { pgDescribe, createTestDb, type Query, type TestDb } from './pgHarness'
import { CN_DEMO, CN_ENTITIES, GLOBAL_DEMO, GLOBAL_ENTITIES, TRIAL_DEMO } from '../../../db/seeds/demo/brand'

const CUSTOMER = '11111111-1111-1111-1111-111111111111'
const CUSTOMER_ENTITY = '11111111-1111-1111-1111-1111111111e1'
const RETIRED =
  '绿源|[Ll]vyuan|Nexus Demo Workspace|Demo Chemicals|Rayong|Map Ta Phut|Jurong|Brightwater|Kestrel|brightwater|kestrel|国网|PTT'

pgDescribe('demo rebrand (real Postgres)', () => {
  let db: TestDb
  let q: Query
  let rebrand: typeof import('../../../db/seeds/demo/rebrand')
  let sql: Parameters<(typeof import('../../../db/seeds/demo/rebrand'))['planDemoRebrand']>[0]

  /** Every row that belongs to the customer organisation, and the shared catalogue, as text. */
  const outsideTheDemo = async () =>
    JSON.stringify({
      org: await q(`SELECT to_jsonb(o) AS r FROM organisations o WHERE id = $1`, [CUSTOMER]),
      entities: await q(`SELECT to_jsonb(e) AS r FROM org_entities e WHERE org_id = $1 ORDER BY id`, [CUSTOMER]),
      users: await q(`SELECT to_jsonb(u) AS r FROM users u WHERE org_id = $1 ORDER BY id`, [CUSTOMER]),
      facilities: await q(`SELECT to_jsonb(f) AS r FROM facilities f WHERE org_id = $1 ORDER BY id`, [CUSTOMER]),
      assignments: await q(`SELECT to_jsonb(a) AS r FROM question_assignments a WHERE org_id = $1 ORDER BY id`, [
        CUSTOMER,
      ]),
      audit: await q(`SELECT to_jsonb(a) AS r FROM audit_log a WHERE org_id = $1 ORDER BY id`, [CUSTOMER]),
      catalogue: await q(`SELECT md5(string_agg(i::text, '|' ORDER BY i.id)) AS h FROM questionnaire_item i`),
      platform: await q(`SELECT to_jsonb(o) AS r FROM organisations o WHERE kind <> 'tenant' ORDER BY id`),
    })

  beforeAll(async () => {
    db = await createTestDb('rebrand', { cn: true, publicDemo: true })
    q = db.q
    rebrand = await import('../../../db/seeds/demo/rebrand')
    sql = (await import('../../../server/platform/db')).getDb()
  }, 240_000)
  afterAll(async () => {
    await db.close()
  })

  it('a database seeded today needs no rename, and every table is classified', async () => {
    const plan = await rebrand.planDemoRebrand(sql)
    expect(plan.orgs.map((o) => o.state)).toEqual(['in_scope', 'in_scope', 'in_scope', 'in_scope'])
    expect(plan.total).toBe(0)
    expect(plan.sweep).toEqual([])
    expect(plan.identity).toEqual([])
    expect(plan.blockers).toEqual([])
    // A new table must be listed in rebrand.ts (scoped, child-scoped, protected or unscoped).
    expect(plan.unclassified).toEqual([])
    expect((await rebrand.applyDemoRebrand(sql, plan)).applied).toBe(false)
  })

  it('names in a new seed are the Aeiforo ones', async () => {
    const orgs = await q(`SELECT id::text AS id, name, slug FROM organisations WHERE kind = 'tenant' ORDER BY id`)
    expect(orgs).toEqual([
      { id: GLOBAL_DEMO.id, name: GLOBAL_DEMO.name, slug: GLOBAL_DEMO.slug },
      { id: CN_DEMO.id, name: CN_DEMO.name, slug: CN_DEMO.slug },
      { id: TRIAL_DEMO.active.orgId, name: TRIAL_DEMO.active.name, slug: TRIAL_DEMO.active.slug },
      { id: TRIAL_DEMO.expired.orgId, name: TRIAL_DEMO.expired.name, slug: TRIAL_DEMO.expired.slug },
    ])
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM users WHERE org_id = $1 AND email NOT LIKE $2`, [
      CN_DEMO.id,
      `%@${CN_DEMO.domain}`,
    ])
    expect(n).toBe(0)
  })

  it('put the database back under the retired names, next to a look-alike customer', async () => {
    const G = GLOBAL_DEMO.id
    const C = CN_DEMO.id
    await q(
      `UPDATE organisations SET name = 'Nexus Demo Workspace', slug = 'nexus-demo', legal_name = 'Nexus Demo Workspace Ltd',
                    industry = 'Sustainability' WHERE id = $1`,
      [G],
    )
    await q(
      `UPDATE organisations SET name = '绿源控股集团 (Lvyuan Holdings Group)', name_zh = '绿源控股集团', slug = 'lvyuan-cn-demo',
                    legal_name = '绿源控股集团股份有限公司', legal_name_zh = '绿源控股集团股份有限公司',
                    website = 'https://lvyuan.example', stock_code_a = '601888', stock_code_h = '02888' WHERE id = $1`,
      [C],
    )
    await q(`UPDATE organisations SET name = 'Brightwater Foods', slug = 'brightwater-foods-demo' WHERE id = $1`, [
      TRIAL_DEMO.active.orgId,
    ])
    await q(`UPDATE organisations SET name = 'Kestrel Logistics', slug = 'kestrel-logistics-demo' WHERE id = $1`, [
      TRIAL_DEMO.expired.orgId,
    ])
    const old: Record<string, [string, string, string]> = {
      e001: ['Demo Chemicals Group PCL', 'DCG', 'Thailand'],
      e010: ['Chemicals', 'CHEM', 'Thailand'],
      e020: ['Demo Chemicals Thailand', 'DC-TH', 'Thailand'],
      e021: ['Demo Chemicals International (SG)', 'DC-SG', 'Singapore'],
      e022: ['Thai Polyethylene Co.', 'TPE', 'Thailand'],
      e030: ['Map Ta Phut Olefins Plant', 'MTP-OLE', 'Thailand'],
      e031: ['Rayong Aromatics Complex', 'RAY-ARO', 'Thailand'],
      e032: ['Jurong Island Terminal', 'JUR-TRM', 'Singapore'],
      e033: ['Rayong Polyethylene Plant', 'TPE-RAY', 'Thailand'],
    }
    for (const [tail, [name, code, country]] of Object.entries(old))
      await q(`UPDATE org_entities SET name = $2, code = $3, country = $4 WHERE id = $1`, [
        `00000000-0000-0000-0000-00000000${tail}`,
        name,
        code,
        country,
      ])
    await q(
      `UPDATE org_entities SET name = replace(replace(name, 'Aeiforo（中国）控股集团', '绿源控股集团'), 'Aeiforo ', '绿源'),
                    code = replace(code, 'AF', 'LY') WHERE org_id = $1`,
      [C],
    )
    await q(`UPDATE org_entities SET name = 'Brightwater Foods' WHERE org_id = $1`, [TRIAL_DEMO.active.orgId])
    await q(`UPDATE facilities SET name = 'Rayong Refinery', latitude = 12.6814, longitude = 101.2778
              WHERE id = '00000000-0000-0000-0000-f00000000001'`)
    for (const [table, cols] of [
      ['users', ['email']],
      ['org_members', ['email']],
      ['question_assignments', ['assignee_email', 'assigned_by']],
    ] as const)
      for (const col of cols)
        await q(
          `UPDATE ${table} SET ${col} = replace(replace(replace(${col}, '${CN_DEMO.domain}', 'lvyuan.example'),
                    'aeiforo-labs.example', 'brightwater.example'), 'aeiforo-ventures.example', 'kestrel.example')
            WHERE org_id = ANY($1::uuid[])`,
          [[C, TRIAL_DEMO.active.orgId, TRIAL_DEMO.expired.orgId]],
        )
    await q(
      `UPDATE question_assignments SET narrative_body = '本报告涵盖绿源控股集团及其二级单位；开设“绿源新能源技工班”。',
                    comment = '99,000 MWh 国网计量电量 × 0.5703'
              WHERE id = (SELECT id FROM question_assignments WHERE org_id = $1 ORDER BY id LIMIT 1)`,
      [C],
    )
    await q(
      `UPDATE question_assignments SET narrative_body = 'One notice at the Rayong Aromatics Complex; operations in Thailand, Singapore and Vietnam.'
              WHERE id = (SELECT id FROM question_assignments WHERE org_id = $1 ORDER BY id LIMIT 1)`,
      [G],
    )
    await q(
      `UPDATE report_sections SET body = replace(body::text, 'Aeiforo Group', 'the Nexus Demo Workspace group')::jsonb WHERE org_id = $1`,
      [G],
    )
    await q(
      `INSERT INTO notifications (org_id, recipient_email, kind, subject, body, params)
             VALUES ($1, 'liu.yang@lvyuan.example', 'assignment', '绿源新材料（四川宜宾）待填报', '来自绿源控股集团', '{"entity":"绿源储能（广东肇庆）"}')`,
      [C],
    )
    await q(
      `INSERT INTO assignment_comments (assignment_id, author_name, author_email, body)
             SELECT id, 'Tom Harris', 'tl@aeiforo.com', 'Check the Map Ta Phut meter against the PTTGC sheet.'
               FROM question_assignments WHERE org_id = $1 ORDER BY id LIMIT 1`,
      [G],
    )
    await q(
      `INSERT INTO evidence (org_id, filename, file_type, storage_path)
             VALUES ($1, '国网电费单-绿源新材料.pdf', 'application/pdf', 'evidence/lvyuan/2026/bill.pdf')`,
      [C],
    )
    await q(
      `INSERT INTO audit_log (org_id, action, resource_type, details)
             VALUES ($1, 'user.login', 'user', '{"email":"wang.jing@lvyuan.example"}')`,
      [C],
    )
    await q(`UPDATE organisations SET licensed_frameworks = ARRAY['gri', 'Rayong, special'] WHERE id = $1`, [G])

    // A customer whose own content contains the same words. None of it may change.
    await q(
      `INSERT INTO organisations (id, name, slug, kind, status, plan, country)
             VALUES ($1, 'Rayong 绿源 Trading', 'nexus-demo-customer', 'tenant', 'active', 'enterprise', 'TH')`,
      [CUSTOMER],
    )
    await q(
      `INSERT INTO org_entities (id, org_id, parent_id, type, name) VALUES ($2, $1, NULL, 'group', 'Demo Chemicals Group PCL — Map Ta Phut')`,
      [CUSTOMER, CUSTOMER_ENTITY],
    )
    await q(
      `INSERT INTO users (org_id, email, name, password_hash) VALUES ($1, 'buyer@lvyuan.example', 'Kestrel Brightwater', 'x')`,
      [CUSTOMER],
    )
    await q(`INSERT INTO facilities (org_id, name, code) VALUES ($1, 'Rayong Refinery', 'PTT-1')`, [CUSTOMER])
    await q(
      `INSERT INTO audit_log (org_id, action, resource_type, details) VALUES ($1, 'x', 'user', '{"note":"绿源 Nexus Demo Workspace"}')`,
      [CUSTOMER],
    )
    await q(
      `INSERT INTO question_assignments (org_id, framework_id, questionnaire_item_id, gri_code, line_item, entity_id,
                                         assignee_email, assignee_name, status, comment, narrative_body, assigned_by)
       SELECT $1, 'gri', id, gri_code, line_item, $2, 'buyer@lvyuan.example', 'Kestrel', 'in_progress',
              '国网计量电量 Nexus Demo Workspace', '绿源控股集团 Jurong PTTGC', 'buyer@lvyuan.example'
         FROM questionnaire_item WHERE framework_id = 'gri' ORDER BY id LIMIT 1`,
      [CUSTOMER, CUSTOMER_ENTITY],
    )
  })

  let before = ''
  it('the dry run lists what would change and writes nothing', async () => {
    before = await outsideTheDemo()
    const dump = async () => JSON.stringify(await q(`SELECT name, slug FROM organisations ORDER BY id`))
    const orgsBefore = await dump()
    const plan = await rebrand.planDemoRebrand(sql)
    expect(plan.orgs.every((o) => o.state === 'in_scope')).toBe(true)
    expect(plan.total).toBeGreaterThan(100)
    const swept = plan.sweep.map((c) => `${c.table}.${c.column}`)
    for (const col of [
      'organisations.name',
      'organisations.licensed_frameworks',
      'org_entities.name',
      'users.email',
      'org_members.email',
      'question_assignments.assignee_email',
      'question_assignments.narrative_body',
      'question_assignments.comment',
      'report_sections.body',
      'notifications.params',
      'assignment_comments.body',
      'evidence.filename',
      'facilities.name',
    ])
      expect(swept).toContain(col)
    expect(plan.identity.map((c) => `${c.table}.${c.column}`)).toEqual(
      expect.arrayContaining([
        'organisations.slug',
        'organisations.stock_code_a',
        'org_entities.code',
        'facilities.latitude',
      ]),
    )
    expect(plan.leftAsEvidence).toEqual(
      expect.arrayContaining([
        { table: 'audit_log', column: 'details', rows: 1 },
        { table: 'evidence', column: 'storage_path', rows: 1 },
      ]),
    )
    expect(rebrand.describeRebrand(plan).join('\n')).toContain('zhou.zhenhua@lvyuan.example')
    expect(await dump()).toBe(orgsBefore)
  })

  it('apply renames the demo, and a second pass finds nothing', async () => {
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const result = await rebrand.rebrandDemoOrgs(sql, { apply: true, operator: { email: 'release@aeiforo.com' } })
    quiet.mockRestore()
    expect(result.applied).toBe(true)

    const again = await rebrand.planDemoRebrand(sql)
    expect(again.total).toBe(0)
    expect(again.sweep).toEqual([])

    const [g] = await q(
      `SELECT name, slug, legal_name, industry, licensed_frameworks FROM organisations WHERE id = $1`,
      [GLOBAL_DEMO.id],
    )
    expect(g).toMatchObject({
      name: GLOBAL_DEMO.name,
      slug: GLOBAL_DEMO.slug,
      legal_name: GLOBAL_DEMO.legalName,
      industry: GLOBAL_DEMO.industry,
      licensed_frameworks: ['gri', 'Eastern Plant, special'],
    })
    const [c] = await q(
      `SELECT name, name_zh, slug, legal_name, legal_name_zh, website, stock_code_a, stock_code_h FROM organisations WHERE id = $1`,
      [CN_DEMO.id],
    )
    expect(c).toEqual({
      name: CN_DEMO.name,
      name_zh: CN_DEMO.nameZh,
      slug: CN_DEMO.slug,
      legal_name: CN_DEMO.legalName,
      legal_name_zh: CN_DEMO.legalNameZh,
      website: CN_DEMO.website,
      stock_code_a: CN_DEMO.stockCodeA,
      stock_code_h: CN_DEMO.stockCodeH,
    })
    const entities = await q(
      `SELECT id::text AS id, name, code FROM org_entities WHERE org_id = ANY($1::uuid[]) ORDER BY id`,
      [[GLOBAL_DEMO.id, CN_DEMO.id]],
    )
    expect(entities).toEqual(
      [...GLOBAL_ENTITIES, ...CN_ENTITIES]
        .map((e) => ({ id: e.id, name: e.name, code: e.code }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    )
    // Same rows, same ids: renamed, not duplicated.
    const emails = (await q(`SELECT email FROM users WHERE org_id = $1 ORDER BY email`, [CN_DEMO.id])).map(
      (r) => r.email as string,
    )
    expect(emails).toHaveLength(14)
    expect(emails.every((e) => e.endsWith(`@${CN_DEMO.domain}`))).toBe(true)
    expect((await q(`SELECT email FROM users WHERE org_id = $1`, [TRIAL_DEMO.active.orgId]))[0].email).toBe(
      TRIAL_DEMO.active.email,
    )
    expect((await q(`SELECT email FROM users WHERE org_id = $1`, [TRIAL_DEMO.expired.orgId]))[0].email).toBe(
      TRIAL_DEMO.expired.email,
    )

    const [n] = await q(
      `SELECT narrative_body, comment FROM question_assignments WHERE org_id = $1 AND comment LIKE '99,000%'`,
      [CN_DEMO.id],
    )
    expect(n.narrative_body).toBe(`本报告涵盖 ${CN_DEMO.nameZh}及其二级单位；开设“Aeiforo 新能源技工班”。`)
    expect(n.comment).toBe('99,000 MWh 电网结算电量 × 0.5703')
    const [note] = await q(`SELECT subject, body, params, recipient_email FROM notifications WHERE org_id = $1`, [
      CN_DEMO.id,
    ])
    expect(note).toEqual({
      subject: 'Aeiforo 新材料（四川宜宾）待填报',
      body: `来自 ${CN_DEMO.nameZh}`,
      params: { entity: 'Aeiforo 储能（广东肇庆）' },
      recipient_email: `liu.yang@${CN_DEMO.domain}`,
    })
    const [f] = await q(
      `SELECT name, latitude::float AS lat FROM facilities WHERE id = '00000000-0000-0000-0000-f00000000001'`,
    )
    expect(f).toEqual({ name: 'Refinery Alpha', lat: 54.61 })

    // Nothing retired is left in any text of the demo's working tables.
    for (const table of [
      'organisations',
      'org_entities',
      'users',
      'org_members',
      'question_assignments',
      'report_sections',
      'report_citations',
      'notifications',
      'facilities',
    ]) {
      const col = table === 'organisations' ? 'id' : 'org_id'
      const [{ n: left }] = await q(
        `SELECT count(*)::int AS n FROM ${table} t WHERE ${col} = ANY($1::uuid[]) AND to_jsonb(t)::text ~ $2`,
        [[GLOBAL_DEMO.id, CN_DEMO.id, TRIAL_DEMO.active.orgId, TRIAL_DEMO.expired.orgId], RETIRED],
      )
      expect({ table, left }).toEqual({ table, left: 0 })
    }

    // Evidence of what happened is kept as it was; the rename itself is on the operator trail.
    expect(
      (await q(`SELECT details FROM audit_log WHERE org_id = $1 AND action = 'user.login'`, [CN_DEMO.id]))[0].details,
    ).toEqual({
      email: 'wang.jing@lvyuan.example',
    })
    expect(
      (
        await q(`SELECT filename, storage_path FROM evidence WHERE org_id = $1 AND storage_path IS NOT NULL`, [
          CN_DEMO.id,
        ])
      )[0],
    ).toEqual({
      filename: '电网电费单-Aeiforo 新材料.pdf',
      storage_path: 'evidence/lvyuan/2026/bill.pdf',
    })
    const trail = await q(
      `SELECT operator_email, target_org_id::text AS org FROM platform_audit_log WHERE action = 'demo.rebranded' ORDER BY 2`,
    )
    expect(trail).toHaveLength(4)
    expect(trail[0]).toEqual({ operator_email: 'release@aeiforo.com', org: GLOBAL_DEMO.id })
  })

  it('the customer organisation and the shared catalogue are unchanged, to the byte', async () => {
    expect(await outsideTheDemo()).toBe(before)
    expect((await q(`SELECT name, slug FROM organisations WHERE id = $1`, [CUSTOMER]))[0]).toEqual({
      name: 'Rayong 绿源 Trading',
      slug: 'nexus-demo-customer',
    })
  })

  it('re-seeding after the rename adds no second set of rows', async () => {
    const count = async () =>
      (
        await q(`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM org_entities)::int AS entities,
                       (SELECT count(*) FROM organisations)::int AS orgs, (SELECT count(*) FROM org_members)::int AS members`)
      )[0]
    const was = await count()
    const { seedDemo } = await import('../../../db/seeds/demo/index')
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    try {
      await seedDemo(sql, { cn: true })
    } finally {
      quiet.mockRestore()
    }
    expect(await count()).toEqual(was)
    expect((await rebrand.planDemoRebrand(sql)).total).toBe(0)
  }, 240_000)

  it('an organisation that has a demo id but is not the demo is left alone', async () => {
    await q(`UPDATE organisations SET slug = 'someone-else', name = '绿源 (not the demo)' WHERE id = $1`, [CN_DEMO.id])
    const plan = await rebrand.planDemoRebrand(sql)
    expect(plan.orgs.find((o) => o.id === CN_DEMO.id)?.state).toBe('foreign')
    expect(plan.ids).not.toContain(CN_DEMO.id)
    expect(plan.total).toBe(0)
    await rebrand.applyDemoRebrand(sql, plan)
    expect((await q(`SELECT name FROM organisations WHERE id = $1`, [CN_DEMO.id]))[0].name).toBe('绿源 (not the demo)')
    await q(`UPDATE organisations SET slug = 'lvyuan-cn-demo' WHERE id = $1`, [CN_DEMO.id])
  })

  it('a sign-in email that someone else already holds blocks the change; nothing is written', async () => {
    await q(`UPDATE users SET email = 'wang.jing@lvyuan.example' WHERE org_id = $1 AND email = $2`, [
      CN_DEMO.id,
      `wang.jing@${CN_DEMO.domain}`,
    ])
    await q(`INSERT INTO users (org_id, email, name, password_hash) VALUES ($1, $2, 'Taken', 'x')`, [
      CUSTOMER,
      `wang.jing@${CN_DEMO.domain}`,
    ])
    const plan = await rebrand.planDemoRebrand(sql)
    expect(plan.blockers.join('\n')).toContain(`wang.jing@${CN_DEMO.domain}`)
    await expect(rebrand.applyDemoRebrand(sql, plan)).rejects.toThrow(/refused/)
    expect((await q(`SELECT name FROM organisations WHERE id = $1`, [CN_DEMO.id]))[0].name).toBe('绿源 (not the demo)')
  })
})
