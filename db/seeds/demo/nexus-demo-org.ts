/**
 * Demo seed — "Nexus Demo Workspace" (org …0001) and its six demo users.
 *
 * NEVER runs in production: db/seed.ts refuses `--demo` when NODE_ENV=production
 * and against any non-local database unless NEXUS_ALLOW_REMOTE_DB=1 (a Neon
 * dev branch). Moved out of POST /api/setup, which used to create these
 * accounts — with a published password — on the production database.
 *
 * Demo password: DEMO_PASSWORD env var, default "demo2026".
 * Accounts (role = shared/access slug, identical in user_roles and org_members):
 *   admin@aeiforo.com  platform_admin            so@aeiforo.com   group_sustainability_officer
 *   tl@aeiforo.com     subsidiary_lead           fm@aeiforo.com   plant_manager
 *   maya@aeiforo.com   data_contributor          aud@aeiforo.com  auditor
 */
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../../../api/_db.js'
import { ensureSystemRoles, setUserRole } from '../../../api/_roles.js'
import { REFERENCE_FRAMEWORKS } from '../reference/index.js'

export const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const DEMO_ADMIN = '00000000-0000-0000-0000-000000000100'

const DEMO_USERS: Array<{ id: string; email: string; name: string; role: string }> = [
  { id: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com', name: 'Jane Mitchell', role: 'platform_admin' },
  { id: '00000000-0000-0000-0000-000000000101', email: 'tl@aeiforo.com', name: 'David Chen', role: 'subsidiary_lead' },
  { id: '00000000-0000-0000-0000-000000000102', email: 'fm@aeiforo.com', name: 'Maria Santos', role: 'plant_manager' },
  { id: '00000000-0000-0000-0000-000000000103', email: 'so@aeiforo.com', name: 'Priya Sharma', role: 'group_sustainability_officer' },
  { id: '00000000-0000-0000-0000-000000000201', email: 'maya@aeiforo.com', name: 'Maya Prasert', role: 'data_contributor' },
  { id: '00000000-0000-0000-0000-000000000202', email: 'aud@aeiforo.com', name: 'External Auditor', role: 'auditor' },
]

export async function seedNexusDemoOrg(sql: Sql): Promise<{ users: number }> {
    await sql`INSERT INTO organisations (id, name, slug, industry, country) VALUES (${DEMO_ORG}, 'Nexus Demo Workspace', 'nexus-demo', 'Sustainability', 'GB') ON CONFLICT DO NOTHING`
    await ensureSystemRoles(sql, DEMO_ORG)

    const hash = bcrypt.hashSync(process.env.DEMO_PASSWORD || 'demo2026', 10)
    for (const u of DEMO_USERS) {
      await sql`INSERT INTO users (id, org_id, email, name, password_hash) VALUES (${u.id}, ${DEMO_ORG}, ${u.email}, ${u.name}, ${hash}) ON CONFLICT DO NOTHING`
      await setUserRole(sql, u.id, DEMO_ORG, u.role)
    }

    // Frameworks the reference seed installs, switched on for the demo tenant
    // (the China pack stays opt-in, as before).
    for (const fw of REFERENCE_FRAMEWORKS.filter(f => !['gri', 'cn-sse', 'cn-csds', 'hkex-esg', 'cass-esg'].includes(f))) {
      await sql`
        INSERT INTO org_framework_enablement (org_id, framework_id, enabled, enabled_by)
        VALUES (${DEMO_ORG}, ${fw}, true, ${DEMO_ADMIN})
        ON CONFLICT (org_id, framework_id) DO UPDATE SET enabled = true
      `
    }

    // --- Seed facilities ---
    const ORG = '00000000-0000-0000-0000-000000000001'
    const facilities = [
      ['00000000-0000-0000-0000-f00000000001','Refinery Alpha','F-ALPHA','Industrial Zone A','GB','refinery',12.6814,101.2778,185000],
      ['00000000-0000-0000-0000-f00000000002','Olefins Plant Beta','F-BETA','Industrial Zone B','GB','olefins',12.7105,101.1548,320000],
      ['00000000-0000-0000-0000-f00000000003','Aromatics Complex Gamma','F-GAMMA','Industrial Zone B','GB','aromatics',12.7082,101.1601,210000],
      ['00000000-0000-0000-0000-f00000000004','Polymers Plant Delta','F-DELTA','Industrial Zone B','GB','polymers',12.6950,101.1680,160000],
      ['00000000-0000-0000-0000-f00000000005','Logistics Terminal Epsilon','F-EPSILON','Industrial Zone C','GB','logistics',13.3611,100.9847,0],
      ['00000000-0000-0000-0000-f00000000006','Green Chem Plant Zeta','F-ZETA','Industrial Zone D','GB','green_chem',14.1200,100.6250,45000],
      ['00000000-0000-0000-0000-f00000000007','Bioplastics R&D Center','F-BIO','Industrial Zone B','GB','green_chem',12.6880,101.2500,12000],
      ['00000000-0000-0000-0000-f00000000008','Utilities & Power Eta','F-ETA','Industrial Zone B','GB','utilities',12.7000,101.1700,0],
    ] as const
    for (const [id, name, code, location, country, type, lat, lng, vol] of facilities) {
      await sql`INSERT INTO facilities (id, org_id, name, code, location, country, type, latitude, longitude, production_volume) VALUES (${id}, ${ORG}, ${name}, ${code}, ${location}, ${country}, ${type}, ${lat}, ${lng}, ${vol}) ON CONFLICT DO NOTHING`
    }

    // --- Seed activity data (Q1 2026 for facilities 1-4, Scope 1/2/3) ---
    // Totals target: S1 ~2.12M, S2 ~945K, S3 ~2.51M tCO2e for the quarter
    const ADMIN = '00000000-0000-0000-0000-000000000100'
    const TL    = '00000000-0000-0000-0000-000000000101'
    const AN    = '00000000-0000-0000-0000-000000000102'
    const F1 = '00000000-0000-0000-0000-f00000000001'
    const F2 = '00000000-0000-0000-0000-f00000000002'
    const F3 = '00000000-0000-0000-0000-f00000000003'
    const F4 = '00000000-0000-0000-0000-f00000000004'

    // Each row: [id, facility_id, month, scope, category, fuel_type, activity_value, activity_unit, ef, ef_source, co2e, co2, ch4, n2o, status, submitted_by, approved_by]
    const activityRows: [string,string,number,number,string,string,number,string,number,string,number,number,number,number,string,string,string|null][] = [
      // --- Facility 1: Refinery Alpha ---
      // Scope 1
      ['a0000000-0000-0000-0000-000000000001',F1,1,1,'Stationary combustion','Natural gas',  48200,'TJ',56.1,'IPCC 2006',  195200, 194100,  820,  280,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000002',F1,2,1,'Stationary combustion','Natural gas',  46800,'TJ',56.1,'IPCC 2006',  189500, 188400,  810,  290,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000003',F1,3,1,'Stationary combustion','Natural gas',  49100,'TJ',56.1,'IPCC 2006',  198800, 197700,  830,  270,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000004',F1,1,1,'Process emissions','Crude oil',       12400,'kL',2.68,'API Compendium',33300, 33100,   150,   50,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000005',F1,2,1,'Process emissions','Crude oil',       11800,'kL',2.68,'API Compendium',31700, 31500,   140,   60,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000006',F1,3,1,'Process emissions','Crude oil',       12700,'kL',2.68,'API Compendium',34100, 33900,   150,   50,'submitted',AN,null],
      // Scope 2
      ['a0000000-0000-0000-0000-000000000007',F1,1,2,'Purchased electricity','Grid',        280000,'MWh',0.4987,'DEFRA 2024',  82100,  81800,  210,   90,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000008',F1,2,2,'Purchased electricity','Grid',        272000,'MWh',0.4987,'DEFRA 2024',  79700,  79400,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000009',F1,3,2,'Purchased electricity','Grid',        285000,'MWh',0.4987,'DEFRA 2024',  83600,  83300,  210,   90,'submitted',AN,null],
      // Scope 3
      ['a0000000-0000-0000-0000-000000000010',F1,1,3,'Cat 1 - Purchased goods','Feedstock', 450000,'t',1.82,'ecoinvent 3.10', 210000,208000, 1500,  500,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000011',F1,2,3,'Cat 1 - Purchased goods','Feedstock', 438000,'t',1.82,'ecoinvent 3.10', 204500,202500, 1500,  500,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000012',F1,3,3,'Cat 1 - Purchased goods','Feedstock', 462000,'t',1.82,'ecoinvent 3.10', 215800,213800, 1500,  500,'draft',AN,null],

      // --- Facility 2: Olefins Plant Beta ---
      // Scope 1
      ['a0000000-0000-0000-0000-000000000013',F2,1,1,'Stationary combustion','Natural gas',  62000,'TJ',56.1,'IPCC 2006',  251200, 249800, 1050,  350,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000014',F2,2,1,'Stationary combustion','Natural gas',  60500,'TJ',56.1,'IPCC 2006',  245100, 243700, 1040,  360,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000015',F2,3,1,'Stationary combustion','Natural gas',  63200,'TJ',56.1,'IPCC 2006',  256000, 254600, 1050,  350,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000016',F2,1,1,'Fugitive emissions','Methane',         8400,'t',25.0,'IPCC AR5',      18500,  4200, 14100,  200,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000017',F2,2,1,'Fugitive emissions','Methane',         8200,'t',25.0,'IPCC AR5',      18100,  4100, 13800,  200,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000018',F2,3,1,'Fugitive emissions','Methane',         9100,'t',25.0,'IPCC AR5',      20100,  4600, 15300,  200,'submitted',AN,null],
      // Scope 2
      ['a0000000-0000-0000-0000-000000000019',F2,1,2,'Purchased electricity','Grid',        195000,'MWh',0.4987,'DEFRA 2024',  57200,  56900,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000020',F2,2,2,'Purchased electricity','Grid',        188000,'MWh',0.4987,'DEFRA 2024',  55100,  54800,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000021',F2,3,2,'Purchased electricity','Grid',        200000,'MWh',0.4987,'DEFRA 2024',  58700,  58400,  200,  100,'approved',AN,TL],
      // Scope 3
      ['a0000000-0000-0000-0000-000000000022',F2,1,3,'Cat 1 - Purchased goods','Naphtha',  310000,'t',2.41,'IPCC 2006', 247000,244800, 1600,  600,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000023',F2,2,3,'Cat 1 - Purchased goods','Naphtha',  302000,'t',2.41,'IPCC 2006', 240600,238400, 1600,  600,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000024',F2,3,3,'Cat 1 - Purchased goods','Naphtha',  318000,'t',2.41,'IPCC 2006', 253200,251000, 1600,  600,'submitted',AN,null],

      // --- Facility 3: Aromatics Complex Gamma ---
      // Scope 1
      ['a0000000-0000-0000-0000-000000000025',F3,1,1,'Stationary combustion','Fuel oil',    28500,'TJ',77.4,'IPCC 2006',  68400,  67800,  420,  180,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000026',F3,2,1,'Stationary combustion','Fuel oil',    27800,'TJ',77.4,'IPCC 2006',  66700,  66100,  420,  180,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000027',F3,3,1,'Stationary combustion','Fuel oil',    29200,'TJ',77.4,'IPCC 2006',  70100,  69500,  420,  180,'approved',AN,TL],
      // Scope 2
      ['a0000000-0000-0000-0000-000000000028',F3,1,2,'Purchased electricity','Grid',        165000,'MWh',0.4987,'DEFRA 2024',  48400,  48100,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000029',F3,2,2,'Purchased electricity','Grid',        160000,'MWh',0.4987,'DEFRA 2024',  46900,  46600,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000030',F3,3,2,'Purchased electricity','Grid',        168000,'MWh',0.4987,'DEFRA 2024',  49300,  49000,  200,  100,'draft',AN,null],
      // Scope 3
      ['a0000000-0000-0000-0000-000000000031',F3,1,3,'Cat 4 - Transportation','Diesel',     84000,'t',3.17,'IPCC 2006', 110500,109500,  700,  300,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000032',F3,2,3,'Cat 4 - Transportation','Diesel',     81000,'t',3.17,'IPCC 2006', 106600,105600,  700,  300,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000033',F3,3,3,'Cat 4 - Transportation','Diesel',     86000,'t',3.17,'IPCC 2006', 113100,112100,  700,  300,'approved',AN,TL],

      // --- Facility 4: Polymers Plant Delta ---
      // Scope 1
      ['a0000000-0000-0000-0000-000000000034',F4,1,1,'Stationary combustion','Natural gas',  18500,'TJ',56.1,'IPCC 2006',   74900,  74400,  370,  130,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000035',F4,2,1,'Stationary combustion','Natural gas',  18000,'TJ',56.1,'IPCC 2006',   72900,  72400,  370,  130,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000036',F4,3,1,'Stationary combustion','Natural gas',  18800,'TJ',56.1,'IPCC 2006',   76100,  75600,  370,  130,'submitted',AN,null],
      // Scope 2
      ['a0000000-0000-0000-0000-000000000037',F4,1,2,'Purchased electricity','Grid',        145000,'MWh',0.4987,'DEFRA 2024',  42500,  42200,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000038',F4,2,2,'Purchased electricity','Grid',        140000,'MWh',0.4987,'DEFRA 2024',  41100,  40800,  200,  100,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000039',F4,3,2,'Purchased electricity','Grid',        148000,'MWh',0.4987,'DEFRA 2024',  43400,  43100,  200,  100,'approved',AN,TL],
      // Scope 3
      ['a0000000-0000-0000-0000-000000000040',F4,1,3,'Cat 10 - End-of-life','Plastic waste',125000,'t',2.53,'ecoinvent 3.10', 176800,175000, 1300,  500,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000041',F4,2,3,'Cat 10 - End-of-life','Plastic waste',121000,'t',2.53,'ecoinvent 3.10', 171100,169300, 1300,  500,'approved',AN,TL],
      ['a0000000-0000-0000-0000-000000000042',F4,3,3,'Cat 10 - End-of-life','Plastic waste',128000,'t',2.53,'ecoinvent 3.10', 181000,179200, 1300,  500,'approved',AN,TL],
    ]

    for (const [id,fac,month,scope,cat,fuel,val,unit,ef,efSrc,co2e,co2,ch4,n2o,status,subBy,appBy] of activityRows) {
      await sql`INSERT INTO activity_data
        (id, org_id, facility_id, period_year, period_month, scope, category, fuel_type,
         activity_value, activity_unit, emission_factor, ef_source, co2e_tonnes, co2, ch4, n2o,
         status, submitted_by, approved_by,
         submitted_at, approved_at)
        VALUES
        (${id}, ${ORG}, ${fac}, 2026, ${month}, ${scope}, ${cat}, ${fuel},
         ${val}, ${unit}, ${ef}, ${efSrc}, ${co2e}, ${co2}, ${ch4}, ${n2o},
         ${status}, ${subBy}, ${appBy},
         ${status !== 'draft' ? '2026-03-15T10:00:00Z' : null},
         ${status === 'approved' || status === 'anchored' ? '2026-03-20T14:00:00Z' : null})
        ON CONFLICT DO NOTHING`
    }

    // --- Seed workflow tasks ---
    const workflowTasks: [string,string,string,string,string,string,string,string,string|null,string|null,string|null][] = [
      // [id, type, title, description, status, facility_id, priority, assigned_to, assigned_by, submitted_by, due_date]
      ['e0000000-0000-0000-0000-000000000001','data_approval','Approve Q1 Scope 1 — Refinery Alpha','Review and approve stationary combustion data for Jan-Mar 2026','pending',F1,'high',TL,ADMIN,AN,'2026-04-15'],
      ['e0000000-0000-0000-0000-000000000002','data_approval','Approve Q1 Scope 2 — Olefins Plant Beta','Review purchased electricity data for Q1','pending',F2,'medium',TL,ADMIN,AN,'2026-04-18'],
      ['e0000000-0000-0000-0000-000000000003','data_submission','Submit Mar fugitive emissions — Olefins Beta','Complete fugitive emission data entry for March 2026','pending',F2,'high',AN,TL,null,'2026-04-10'],
      ['e0000000-0000-0000-0000-000000000004','calculation_review','Review EF update — Aromatics Gamma Scope 1','Verify updated fuel oil emission factors from IPCC 2006','in_review',F3,'medium',TL,ADMIN,AN,null],
      ['e0000000-0000-0000-0000-000000000005','report_review','Review CDP Climate Change 2026 draft','Final review of CDP questionnaire responses before submission','in_review',F1,'critical',ADMIN,TL,AN,'2026-04-30'],
      ['e0000000-0000-0000-0000-000000000006','data_approval','Approve Q1 Scope 3 — Polymers Plant Delta','Review end-of-life processing data for Q1','in_review',F4,'medium',TL,ADMIN,AN,'2026-04-20'],
      ['e0000000-0000-0000-0000-000000000007','data_approval','Approve Jan Scope 1 — Polymers Plant Delta','Stationary combustion data for January','approved',F4,'medium',TL,ADMIN,AN,null],
      ['e0000000-0000-0000-0000-000000000008','data_submission','Submit Q1 electricity — Aromatics Gamma','Electricity consumption data for Q1 2026','approved',F3,'low',AN,TL,null,null],
      ['e0000000-0000-0000-0000-000000000009','calculation_review','Verify Scope 2 market-based EFs','Check market-based emission factor calculations','approved',F1,'medium',TL,ADMIN,AN,null],
      ['e0000000-0000-0000-0000-000000000010','data_approval','Approve Feb process emissions — Refinery','Process emissions data rejected due to missing supporting docs','rejected',F1,'high',TL,ADMIN,AN,null],
      ['e0000000-0000-0000-0000-000000000011','report_review','Review CSRD ESRS E1 draft report','ESRS E1 climate disclosures need methodology updates','rejected',F2,'critical',ADMIN,TL,AN,'2026-05-15'],
      ['e0000000-0000-0000-0000-000000000012','data_approval','Anchor Q4 2025 Scope 1 — All Facilities','Blockchain-anchored quarterly Scope 1 dataset','anchored',F1,'high',ADMIN,TL,AN,null],
    ]

    for (const [id,type,title,desc,status,facId,priority,assignTo,assignBy,subBy,due] of workflowTasks) {
      await sql`INSERT INTO workflow_tasks
        (id, org_id, type, title, description, status, facility_id, period, priority,
         assigned_to, assigned_by, submitted_by, due_date,
         completed_at)
        VALUES
        (${id}, ${ORG}, ${type}, ${title}, ${desc}, ${status}, ${facId}, 'Q1 2026', ${priority},
         ${assignTo}, ${assignBy}, ${subBy}, ${due},
         ${status === 'approved' || status === 'rejected' || status === 'anchored' ? '2026-03-25T16:00:00Z' : null})
        ON CONFLICT DO NOTHING`
    }

    // --- Seed blockchain records ---
    const blockchainRecords: [string,string,string|null,string,string,number,string,string,string,string,string][] = [
      // [id, record_type, reference_id, data_hash, previous_hash, block_number, tx_hash, verifier_did, facility_name, event_type, status]
      ['b0000000-0000-0000-0000-000000000001','activity_data','a0000000-0000-0000-0000-000000000001',
        '0x7a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b','0x0000000000000000000000000000000000000000000000000000000000000000',
        21300001,'0xabc123def456789012345678901234567890abcdef1234567890abcdef123456','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Refinery Alpha','submitted','confirmed'],
      ['b0000000-0000-0000-0000-000000000002','activity_data','a0000000-0000-0000-0000-000000000013',
        '0x8b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c','0x7a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b',
        21300042,'0xbcd234ef5678901234567890abcdef1234567890abcdef1234567890abcdef12','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Olefins Plant Beta','submitted','confirmed'],
      ['b0000000-0000-0000-0000-000000000003','approval','a0000000-0000-0000-0000-000000000001',
        '0x9c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d','0x8b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
        21310015,'0xcde345f6789012345678901234567890abcdef1234567890abcdef1234567890','did:ethr:0x892e45Dd7745D1643a4c945Cd0e8605g3cE19','Refinery Alpha','approved','confirmed'],
      ['b0000000-0000-0000-0000-000000000004','activity_data','a0000000-0000-0000-0000-000000000025',
        '0xad4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e','0x9c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d',
        21320108,'0xdef456a789012345678901234567890abcdef1234567890abcdef12345678901','did:ethr:0x953f56Ee8856E2754b5d056De1f9716h4dF20','Aromatics Complex Gamma','submitted','submitted'],
      ['b0000000-0000-0000-0000-000000000005','calculation','a0000000-0000-0000-0000-000000000034',
        '0xbe5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f','0xad4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
        21330055,'0xef5678b890123456789012345678901234567890abcdef1234567890abcdef12','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Polymers Plant Delta','submitted','confirmed'],
      ['b0000000-0000-0000-0000-000000000006','approval','a0000000-0000-0000-0000-000000000013',
        '0xcf6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a','0xbe5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f',
        21340022,'0xfa6789c901234567890123456789012345678901234567890abcdef12345678','did:ethr:0x892e45Dd7745D1643a4c945Cd0e8605g3cE19','Olefins Plant Beta','approved','confirmed'],
      ['b0000000-0000-0000-0000-000000000007','activity_data','a0000000-0000-0000-0000-000000000040',
        '0xd07b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b','0xcf6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a',
        21350010,'0x0b789ad012345678901234567890123456789012345678901234567890abcdef','did:ethr:0x953f56Ee8856E2754b5d056De1f9716h4dF20','Polymers Plant Delta','submitted','submitted'],
      ['b0000000-0000-0000-0000-000000000008','report',null,
        '0xe18c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c','0xd07b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b',
        21360033,'0x1c890be123456789012345678901234567890123456789012345678901234567','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Refinery Alpha','anchored','anchored'],
      ['b0000000-0000-0000-0000-000000000009','activity_data','a0000000-0000-0000-0000-000000000007',
        '0xf29d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d','0xe18c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c',
        21370066,'0x2d901cf234567890123456789012345678901234567890123456789012345678','did:ethr:0x892e45Dd7745D1643a4c945Cd0e8605g3cE19','Refinery Alpha','verified','anchored'],
      ['b0000000-0000-0000-0000-000000000010','approval','a0000000-0000-0000-0000-000000000025',
        '0x03ae1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e','0xf29d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d',
        21380019,'0x3ea12d0345678901234567890123456789012345678901234567890123456789','did:ethr:0x953f56Ee8856E2754b5d056De1f9716h4dF20','Aromatics Complex Gamma','approved','confirmed'],
      ['b0000000-0000-0000-0000-000000000011','calculation','a0000000-0000-0000-0000-000000000019',
        '0x14bf2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f','0x03ae1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e',
        21385042,'0x4fb23e1456789012345678901234567890123456789012345678901234567890','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Olefins Plant Beta','verified','anchored'],
      ['b0000000-0000-0000-0000-000000000012','activity_data','a0000000-0000-0000-0000-000000000037',
        '0x25c03b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a','0x14bf2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f',
        21390005,'0x50c34f2567890123456789012345678901234567890123456789012345678901','did:ethr:0x892e45Dd7745D1643a4c945Cd0e8605g3cE19','Polymers Plant Delta','submitted','confirmed'],
      ['b0000000-0000-0000-0000-000000000013','report',null,
        '0x36d14c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b','0x25c03b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a',
        21395018,'0x61d450367890123456789012345678901234567890123456789012345678901a','did:ethr:0x953f56Ee8856E2754b5d056De1f9716h4dF20','Olefins Plant Beta','anchored','anchored'],
      ['b0000000-0000-0000-0000-000000000014','approval','a0000000-0000-0000-0000-000000000034',
        '0x47e25d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c','0x36d14c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b',
        21398007,'0x72e561478901234567890123456789012345678901234567890123456789012b','did:ethr:0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18','Polymers Plant Delta','approved','confirmed'],
      ['b0000000-0000-0000-0000-000000000015','activity_data','a0000000-0000-0000-0000-000000000010',
        '0x58f36e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d','0x47e25d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c',
        21399012,'0x83f672589012345678901234567890123456789012345678901234567890123c','did:ethr:0x892e45Dd7745D1643a4c945Cd0e8605g3cE19','Refinery Alpha','verified','anchored'],
    ]

    for (const [id,recType,refId,dataHash,prevHash,blockNum,txHash,verDid,facName,evtType,status] of blockchainRecords) {
      await sql`INSERT INTO blockchain_records
        (id, org_id, record_type, reference_id, data_hash, previous_hash, block_number,
         transaction_hash, verifier_did, facility_name, event_type, status)
        VALUES
        (${id}, ${ORG}, ${recType}, ${refId}, ${dataHash}, ${prevHash}, ${blockNum},
         ${txHash}, ${verDid}, ${facName}, ${evtType}, ${status})
        ON CONFLICT DO NOTHING`
    }

    // Reports are created through the report lifecycle (db/seeds/demo/reports.ts).

    // --- Seed anomalies ---
    const anomalyRows: [string,string,string,string,string,string,number,string,number,number,number,string][] = [
      // [id, facility_id, type, severity, title, description, scope, metric, expected, actual, deviation_pct, status]
      ['f0000000-0000-0000-0000-000000000001',F2,'spike','critical',
        'Fugitive emissions spike at Olefins Plant Beta',
        'March 2026 fugitive CH4 emissions 11% above 12-month rolling average. Possible valve leak in cracker unit C-401.',
        1,'fugitive_ch4_tonnes',8300,9100,9.6,'open'],
      ['f0000000-0000-0000-0000-000000000002',F1,'trend','warning',
        'Scope 1 intensity at Refinery Alpha above trend',
        'tCO2e per barrel of crude processed has increased 4.2% vs. prior 6-month baseline. Check furnace efficiency.',
        1,'co2e_per_barrel',0.285,0.297,4.2,'investigating'],
      ['f0000000-0000-0000-0000-000000000003',F1,'gap','warning',
        'Scope 2 market/location gap widening',
        'Market-based Scope 2 exceeds location-based by 18%, up from 12% last quarter. Review REC procurement strategy.',
        2,'market_location_ratio',1.12,1.18,5.4,'open'],
      ['f0000000-0000-0000-0000-000000000004',F4,'completeness','warning',
        'Supplier data completeness below threshold',
        'Only 67% of Tier 1 suppliers have submitted FY2026 emission factors. Target is 85% by Q2.',
        3,'supplier_coverage_pct',85,67,-21.2,'open'],
      ['f0000000-0000-0000-0000-000000000005',F3,'consumption','info',
        'Unusual electricity consumption at Aromatics Gamma',
        'March electricity draw 5% above seasonal forecast. Correlates with extended turnaround maintenance window.',
        2,'electricity_mwh',160000,168000,5.0,'resolved'],
    ]

    for (const [id,facId,type,severity,title,desc,scope,metric,expected,actual,dev,status] of anomalyRows) {
      await sql`INSERT INTO anomalies
        (id, org_id, facility_id, type, severity, title, description, scope, metric,
         expected_value, actual_value, deviation_pct, status,
         resolved_at, resolved_by)
        VALUES
        (${id}, ${ORG}, ${facId}, ${type}, ${severity}, ${title}, ${desc}, ${scope}, ${metric},
         ${expected}, ${actual}, ${dev}, ${status},
         ${status === 'resolved' ? '2026-04-02T11:30:00Z' : null},
         ${status === 'resolved' ? TL : null})
        ON CONFLICT DO NOTHING`
    }

    // ═══════════════════════════════════════════
    // Nexus SRD v2.0 — §17 seed data
    // Source: Demo Co FY2025 Sustainability Performance Data (published Feb 2026)
    // ═══════════════════════════════════════════

    // --- Seed reporting_year (FY2026 active) ---
    await sql`INSERT INTO reporting_year (id, organisation_id, year, status)
      VALUES ('11000000-0000-0000-0000-000000000026', ${ORG}, 2026, 'active')
      ON CONFLICT DO NOTHING`

    // --- Seed default workflow_role_assignment for seeded users ---
    // Admin (SO) across all Natural Capital, FM on Financial/Manufacture, etc.
    // Per SRD §9.2 default role mapping. Scope-level assignment (no specific item_id) via section column.
    // SRD-style section-scoped bindings — cascades at query time via rbac helper.
    const sectionAssignments: Array<[userId: string, section: string, role: 'AUTO'|'FM'|'SO'|'TL']> = [
      // ADMIN — Platform Admin (cross-cutting SO on all Natural Capital + governance)
      [ADMIN, 'Natural Capital', 'SO'],
      [ADMIN, 'Social & Relationship Capital', 'SO'],
      // TL — Team Lead for HR/HSE/Supply Chain
      [TL, 'Human Capital', 'TL'],
      [TL, 'Natural Capital', 'TL'],
      // FM on Financial / Manufacture
      ['00000000-0000-0000-0000-000000000102', 'Financial Capital', 'FM'],
      ['00000000-0000-0000-0000-000000000102', 'Manufacture Capital', 'FM'],
    ]

    for (const [userId, section, role] of sectionAssignments) {
      // Assign to all items in the section that match the user's scope
      const items = await sql`SELECT id FROM questionnaire_item WHERE section = ${section}`
      for (const it of items) {
        await sql`INSERT INTO workflow_role_assignment
          (user_id, questionnaire_item_id, section, workflow_role, assigned_by)
          VALUES
          (${userId}, ${it.id}, ${section}, ${role}, ${ADMIN})
          ON CONFLICT DO NOTHING`
      }
    }

  return { users: DEMO_USERS.length }
}
