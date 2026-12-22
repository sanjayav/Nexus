/**
 * Reference seeds — data every Nexus deployment needs, production included.
 * No organisation, user or demo rows (those are db/seeds/demo). Idempotent:
 * CI runs this after `db:migrate` on every deploy.
 *
 *   access        permissions + system roles/permission links for every org (shared/access)
 *   factors       global emission-factor library incl. refrigerant GWP-100 and China MEE / GB/T
 *   frameworks    GRI (neutral catalogue), ESRS E1–G1, ISSB S1/S2, TCFD, CDP, SEC, CA SB-253/261,
 *                 EU Taxonomy, and the China pack CN-SSE, CN-CSDS, HKEX ESG, CASS-ESG
 *   connectors    connector templates
 *   concepts      cross-framework concept mappings (needs the frameworks)
 *   standard      ESG data standard (definitions, cadence, owners) on questionnaire items
 */
import type { Sql } from '../../../server/platform/db.js'
import { syncAccessCatalogue } from '../../../server/access/roles.js'
import { seedEmissionFactors } from './emission-factors.js'
import { seedGRI } from './frameworks/gri.js'
import { seedESRSE1 } from './frameworks/esrs-e1.js'
import { seedESRSE2 } from './frameworks/esrs-e2.js'
import { seedESRSE3 } from './frameworks/esrs-e3.js'
import { seedESRSE4 } from './frameworks/esrs-e4.js'
import { seedESRSE5 } from './frameworks/esrs-e5.js'
import { seedESRSS1 } from './frameworks/esrs-s1.js'
import { seedESRSS2 } from './frameworks/esrs-s2.js'
import { seedESRSS3 } from './frameworks/esrs-s3.js'
import { seedESRSS4 } from './frameworks/esrs-s4.js'
import { seedESRSG1 } from './frameworks/esrs-g1.js'
import { seedISSBS1 } from './frameworks/issb-s1.js'
import { seedISSBS2 } from './frameworks/issb-s2.js'
import { seedTCFD } from './frameworks/tcfd.js'
import { seedCDP } from './frameworks/cdp.js'
import { seedSECClimate } from './frameworks/sec-climate.js'
import { seedCASB253 } from './frameworks/ca-sb253.js'
import { seedCASB261 } from './frameworks/ca-sb261.js'
import { seedEUTaxonomy } from './frameworks/eu-taxonomy.js'
import { seedCNSSE } from './frameworks/cn-sse.js'
import { seedCNCSDS } from './frameworks/cn-csds.js'
import { seedHKEXESG } from './frameworks/hkex-esg.js'
import { seedCASSESG } from './frameworks/cass-esg.js'
import { seedTcfdCsrdExtras } from './frameworks/tcfd-csrd-extras.js'
import { seedConnectorTemplates } from './connector-templates.js'
import { seedConceptMappings } from './concept-mappings.js'
import { seedDataStandard } from './data-standard.js'

/** Framework ids whose catalogue this seed installs (used by the demo seed to enable them). */
export const REFERENCE_FRAMEWORKS = [
  'gri',
  'csrd-e1',
  'csrd-e2',
  'csrd-e3',
  'csrd-e4',
  'csrd-e5',
  'csrd-s1',
  'csrd-s2',
  'csrd-s3',
  'csrd-s4',
  'csrd-g1',
  'issb-s1',
  'issb-s2',
  'tcfd',
  'cdp-2024',
  'sec-climate',
  'ca-sb253',
  'ca-sb261',
  'eu-taxonomy',
  'cn-sse',
  'cn-csds',
  'hkex-esg',
  'cass-esg',
] as const

export async function seedReference(sql: Sql, log: (m: string) => void = () => {}): Promise<void> {
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now()
    const r = await fn()
    log(`  ✓ ${name}${r && typeof r === 'object' ? ' ' + JSON.stringify(r) : ''} (${Date.now() - t0} ms)`)
  }
  await step('access catalogue', () => syncAccessCatalogue(sql))
  await step('emission factors', () => seedEmissionFactors(sql))
  await step('GRI', () => seedGRI(sql))
  await step('ESRS E1–G1', async () => {
    for (const f of [
      seedESRSE1,
      seedESRSE2,
      seedESRSE3,
      seedESRSE4,
      seedESRSE5,
      seedESRSS1,
      seedESRSS2,
      seedESRSS3,
      seedESRSS4,
      seedESRSG1,
    ])
      await f(sql)
  })
  await step('ISSB / TCFD / CDP / SEC / CA / EU Taxonomy', async () => {
    for (const f of [
      seedISSBS1,
      seedISSBS2,
      seedTCFD,
      seedCDP,
      seedSECClimate,
      seedCASB253,
      seedCASB261,
      seedEUTaxonomy,
    ])
      await f(sql)
  })
  await step('China pack (CN-SSE, CN-CSDS, HKEX ESG, CASS-ESG)', async () => {
    for (const f of [seedCNSSE, seedCNCSDS, seedHKEXESG, seedCASSESG]) await f(sql)
  })
  await step('TCFD / CSRD E1 short codes', () => seedTcfdCsrdExtras(sql))
  await step('connector templates', () => seedConnectorTemplates(sql))
  await step('concept mappings', () => seedConceptMappings(sql))
  await step('data standard', () => seedDataStandard(sql))
}
