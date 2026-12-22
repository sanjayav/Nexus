/**
 * Demo personas that the base demo orgs did not have, plus mobile numbers for
 * phone + SMS-code sign-in. Every persona home (src/features/home) can then be
 * opened with a real account in both demo orgs:
 *
 *   Nexus Demo Workspace   ro@aeiforo.com (report_owner) · board@aeiforo.com (board_signatory)
 *                          · author@aeiforo.com (section_author)
 *   绿源控股集团            zhang.lei@ (report_owner) · qian.hui@ (board_signatory, +852 mobile)
 *                          · he.yun@ (section_author)
 *
 * Phones: every 绿源 user gets a fictional +86 138 0000 01xx number; the
 * board signatory is a Hong Kong director (+852). Demo only — the demo seed
 * refuses NODE_ENV=production (index.ts).
 */
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../../../server/platform/db.js'
import { setUserRole } from '../../../server/access/roles.js'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CN_ORG = '00000000-0000-0000-0000-0000000c0001'

interface Persona {
  id: string
  org: string
  email: string
  name: string
  role: string
  phone?: string
}

export const DEMO_PERSONAS: Persona[] = [
  {
    id: '00000000-0000-0000-0000-000000000301',
    org: DEMO_ORG,
    email: 'ro@aeiforo.com',
    name: 'Oliver Grant',
    role: 'report_owner',
  },
  {
    id: '00000000-0000-0000-0000-000000000302',
    org: DEMO_ORG,
    email: 'board@aeiforo.com',
    name: 'Helen Ward',
    role: 'board_signatory',
  },
  {
    id: '00000000-0000-0000-0000-000000000303',
    org: DEMO_ORG,
    email: 'author@aeiforo.com',
    name: 'Sam Okafor',
    role: 'section_author',
  },
  {
    id: '00000000-0000-0000-0000-0000000c0201',
    org: CN_ORG,
    email: 'zhang.lei@lvyuan.example',
    name: '张磊',
    role: 'report_owner',
    phone: '+8613800000120',
  },
  {
    id: '00000000-0000-0000-0000-0000000c0202',
    org: CN_ORG,
    email: 'qian.hui@lvyuan.example',
    name: '钱慧',
    role: 'board_signatory',
    phone: '+85251230202',
  },
  {
    id: '00000000-0000-0000-0000-0000000c0203',
    org: CN_ORG,
    email: 'he.yun@lvyuan.example',
    name: '何芸',
    role: 'section_author',
    phone: '+8613800000122',
  },
]

/** Existing 绿源 users (cn-lvyuan.ts) → fictional mainland mobiles. */
export const CN_DEMO_PHONES: Record<string, string> = {
  'zhou.zhenhua@lvyuan.example': '+8613800000100',
  'wang.jing@lvyuan.example': '+8613800000101',
  'li.mingxuan@lvyuan.example': '+8613800000102',
  'wu.min@lvyuan.example': '+8613800000103',
  'chen.siyuan@lvyuan.example': '+8613800000104',
  'liu.yang@lvyuan.example': '+8613800000105',
  'zhao.xue@lvyuan.example': '+8613800000106',
  'ma.xiaofeng@lvyuan.example': '+8613800000107',
  'lin.xiaotong@lvyuan.example': '+8613800000108',
  'sun.lihua@lvyuan.example': '+8613800000109',
  'huang.wei@lvyuan.example': '+8613800000110',
}

export async function seedDemoPersonas(sql: Sql, opts: { cn?: boolean } = {}): Promise<void> {
  const hashFor = (org: string) =>
    bcrypt.hashSync((org === CN_ORG ? process.env.CN_DEMO_PASSWORD : process.env.DEMO_PASSWORD) || 'demo2026', 10)
  const hashes = new Map<string, string>()

  for (const p of DEMO_PERSONAS) {
    if (p.org === CN_ORG && opts.cn === false) continue
    const org = (await sql`SELECT id FROM organisations WHERE id = ${p.org}`) as Array<{ id: string }>
    if (!org[0]) continue
    if (!hashes.has(p.org)) hashes.set(p.org, hashFor(p.org))
    await sql`
      INSERT INTO users (id, org_id, email, name, password_hash)
      VALUES (${p.id}, ${p.org}, ${p.email}, ${p.name}, ${hashes.get(p.org)!})
      ON CONFLICT DO NOTHING
    `
    const row = (await sql`SELECT id, org_id FROM users WHERE email = ${p.email}`) as Array<{
      id: string
      org_id: string
    }>
    if (!row[0] || row[0].org_id !== p.org) continue
    await setUserRole(sql, row[0].id, p.org, p.role)
    // Group-level membership so org-wide queues and the persona home resolve the entity tree.
    const group = (await sql`
      SELECT id FROM org_entities WHERE org_id = ${p.org} AND parent_id IS NULL ORDER BY created_at ASC LIMIT 1
    `) as Array<{ id: string }>
    const entityId = group[0]?.id
    if (entityId) {
      await sql`
        INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
        VALUES (${p.org}, ${row[0].id}, ${entityId}, ${p.email}, ${p.name}, ${p.role})
        ON CONFLICT (org_id, email, entity_id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, user_id = EXCLUDED.user_id
      `
    }
    if (p.phone)
      await sql`UPDATE users SET phone = ${p.phone} WHERE id = ${row[0].id} AND (phone IS NULL OR phone = ${p.phone})`
  }

  if (opts.cn !== false) {
    for (const [email, phone] of Object.entries(CN_DEMO_PHONES)) {
      await sql`
        UPDATE users SET phone = ${phone}
         WHERE email = ${email} AND org_id = ${CN_ORG}
           AND (phone IS NULL OR phone = ${phone})
           AND NOT EXISTS (SELECT 1 FROM users other WHERE other.phone = ${phone} AND other.email <> ${email})
      `
    }
  }
}
