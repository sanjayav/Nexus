/**
 * Demo seed — the Nexus platform operator and the demo tenants' onboarding
 * state. NEVER production (db/seeds/demo/index.ts refuses NODE_ENV=production).
 *
 *   ops@aeiforo.com  Platform Operator (platform organisation 00000000-…-0000000a0000,
 *                    created by db/migrations/0101). Password: DEMO_PASSWORD, default "demo2026".
 *
 * In production, operators are granted with SQL by a Nexus engineer (README §13):
 *   INSERT INTO platform_operators (user_id, granted_by, note) VALUES (…);
 * and must enable TOTP before the console accepts their session.
 *
 * Both demo tenants were set up before the checklist existed, so they are
 * marked kicked off, get the profile fields the checklist asks for, and the
 * China demo gets a valid 统一社会信用代码 (fictional; check digit per GB 32100-2015).
 */
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../../../server/platform/db.js'
import { PLATFORM_ORG_ID } from '../../../server/tenancy/operator.js'
import { CN_DEMO, GLOBAL_DEMO } from './brand.js'

export const DEMO_OPERATOR = {
  id: '00000000-0000-0000-0000-0000000a0100',
  email: 'ops@aeiforo.com',
  name: 'Nexus Operations',
}
const DEMO_ORG = GLOBAL_DEMO.id
const CN_ORG = CN_DEMO.id

export async function seedPlatformOperator(sql: Sql): Promise<void> {
  const hash = bcrypt.hashSync(process.env.DEMO_PASSWORD || 'demo2026', 10)
  await sql`
    INSERT INTO users (id, org_id, email, name, password_hash, locale)
    VALUES (${DEMO_OPERATOR.id}, ${PLATFORM_ORG_ID}, ${DEMO_OPERATOR.email}, ${DEMO_OPERATOR.name}, ${hash}, 'en')
    ON CONFLICT (id) DO UPDATE SET org_id = EXCLUDED.org_id, password_hash = EXCLUDED.password_hash
  `
  await sql`
    INSERT INTO platform_operators (user_id, granted_by, note)
    VALUES (${DEMO_OPERATOR.id}, 'db/seeds/demo', 'Demo platform operator (local only)')
    ON CONFLICT (user_id) DO NOTHING
  `
}

export async function seedDemoOnboardingState(sql: Sql): Promise<void> {
  await sql`
    UPDATE organisations SET legal_name = COALESCE(legal_name, ${GLOBAL_DEMO.legalName}), name_zh = COALESCE(name_zh, ${GLOBAL_DEMO.nameZh}),
           legal_name_zh = COALESCE(legal_name_zh, ${GLOBAL_DEMO.legalNameZh}), consolidation_method = COALESCE(consolidation_method, 'operational_control'),
           plan = 'enterprise', provisioned_at = COALESCE(provisioned_at, created_at)
    WHERE id = ${DEMO_ORG}
  `
  await sql`
    UPDATE organisations SET name_zh = COALESCE(name_zh, ${CN_DEMO.nameZh}), legal_name_zh = COALESCE(legal_name_zh, ${CN_DEMO.legalNameZh}),
           uscc = COALESCE(uscc, ${CN_DEMO.uscc}), stock_code_a = COALESCE(stock_code_a, ${CN_DEMO.stockCodeA}), stock_code_h = COALESCE(stock_code_h, ${CN_DEMO.stockCodeH}),
           listing_venue = COALESCE(listing_venue, 'sse_main'), consolidation_method = COALESCE(consolidation_method, 'operational_control'),
           plan = 'enterprise', provisioned_at = COALESCE(provisioned_at, created_at)
    WHERE id = ${CN_ORG}
  `
  await sql`
    INSERT INTO org_setup_state (org_id, roles_confirmed_at, kickoff_at, kickoff_year)
    SELECT id, now(), now(), EXTRACT(YEAR FROM now())::int FROM organisations WHERE id IN (${DEMO_ORG}, ${CN_ORG})
    ON CONFLICT (org_id) DO UPDATE SET roles_confirmed_at = COALESCE(org_setup_state.roles_confirmed_at, now()),
                                       kickoff_at = COALESCE(org_setup_state.kickoff_at, now())
  `
}
