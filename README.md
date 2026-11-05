# Nexus

Nexus (built by Aeiforo) is a multi-tenant sustainability reporting platform. Nexus staff provision each client organisation. The client's admin then sets the organisation up and invites people. Contributors answer assigned disclosure items, and every figure passes preparer → reviewer → approver under four-eyes. The approved figures feed one report per reporting period. That report is frozen into a hashed candidate, signed by the board, locked, published and publicly verifiable. The UI is bilingual (English / 简体中文), and there is a China edition for mainland and A+H issuers (§9).

- **Frameworks** (`src/lib/frameworks.ts`, catalogues in `db/seeds/reference/frameworks/`): GRI, CSRD/ESRS E1–E5 S1–S4 G1, ISSB IFRS S1/S2, TCFD, CDP Climate, SEC Climate, California SB 253/261, EU Taxonomy. China pack: CN-SSE (SSE/SZSE/BSE guidelines), CN-CSDS (MOF basic + climate), HKEX ESG (Appendix C2), CASS-ESG 5.0.
- **Stack**: React 18 + TypeScript SPA (Vite, Tailwind 3, React Router 7, Recharts, framer-motion). The backend is Vercel serverless functions in `api/` on Postgres: the Neon HTTP driver in production and node-postgres locally. Code shared by both sides lives in `shared/`.

Contents: [1 Run locally](#1-run-locally) · [2 Configuration](#2-configuration) · [3 Architecture](#3-architecture-and-structure) · [4 Database](#4-database-and-migrations) · [5 Roles](#5-roles-and-permissions) · [6 Security](#6-security-model) · [7 End-to-end flow](#7-the-end-to-end-flow) · [8 Modules](#8-modules) · [9 China edition](#9-china-edition) · [10 i18n](#10-internationalisation) · [11 Testing](#11-testing) · [12 CI and deploy](#12-ci-and-deploy) · [13 Production cut-over](#13-production-cut-over-checklist) · [14 Status](#14-status-and-what-is-not-built-yet)

---

## 1. Run locally

> **Local development never points at production.** `.env` holds production credentials, so never run anything with it. Local tooling reads `.env.development.local` first. `db/migrate.ts`, `db/seed.ts` and `scripts/_env.ts` refuse a non-local `DATABASE_URL` outside `NODE_ENV=production` unless `NEXUS_ALLOW_REMOTE_DB=1` is set, and `db:reset:local` only ever touches localhost.

Prerequisites: Node 22 and Postgres 14+ on `localhost:5432`.

```bash
npm install
createdb nexus_dev
cp .env.local.example .env.development.local   # set DATABASE_URL=postgresql://<you>@localhost:5432/nexus_dev and JWT_SECRET (openssl rand -hex 32)
npm run db:reset:local    # drop schema → db/migrations → reference seed → demo seed → backfills (localhost only)
npm run dev:all           # Vite http://localhost:5173 + API http://localhost:3000 (Vite proxies /api)
```

- `npm run db:seed:local` re-applies migrations and seeds without dropping anything.
- `scripts/dev-api.ts` reloads only the route module on each request. Restart the API after changing an `api/_*.ts` helper.
- **Several stacks side by side** (for example, one per engineer): process env wins over the dotenv files. Prefix every command with your own database and ports:
  ```bash
  export DATABASE_URL=postgresql://<you>@localhost:5432/nexus_e2 API_PORT=3102 VERCEL_API_URL=http://localhost:3102
  npm run db:reset:local && npm run dev:api &
  npx vite --port 5202 --strictPort &
  ```

**Demo accounts.** The password is `demo2026` for every account (or `DEMO_PASSWORD` / `CN_DEMO_PASSWORD` if set when seeding). Every tenant user lands on `/`, which renders the home for their role (§7.7).

| Organisation | Email | Role |
|---|---|---|
| Nexus Platform (operator, no tenant data) | `ops@aeiforo.com` | `platform_operator` → `/console` |
| Nexus Demo Workspace (global, English) | `admin@aeiforo.com` | `platform_admin` |
| | `so@aeiforo.com` | `group_sustainability_officer` |
| | `ro@aeiforo.com` | `report_owner` |
| | `board@aeiforo.com` | `board_signatory` |
| | `tl@aeiforo.com` | `subsidiary_lead` |
| | `fm@aeiforo.com` | `plant_manager` |
| | `author@aeiforo.com` | `section_author` |
| | `maya@aeiforo.com` | `data_contributor` |
| | `aud@aeiforo.com` | `auditor` |
| 绿源控股集团 (A+H demo, market `cn`, zh UI) | `zhou.zhenhua@lvyuan.example` | `platform_admin` |
| | `wang.jing@lvyuan.example` | `group_sustainability_officer` |
| | `zhang.lei@lvyuan.example` | `report_owner` |
| | `qian.hui@lvyuan.example` | `board_signatory` (mobile +852 5123 0202) |
| | `li.mingxuan@` / `wu.min@lvyuan.example` | `subsidiary_lead` |
| | `chen.siyuan@` / `ma.xiaofeng@lvyuan.example` | `plant_manager` |
| | `he.yun@lvyuan.example` | `section_author` |
| | `liu.yang@` / `zhao.xue@` / `sun.lihua@` / `lin.xiaotong@lvyuan.example` | `data_contributor` |
| | `huang.wei@lvyuan.example` | `auditor` |

- **Phone sign-in.** Every 绿源 user also has a mobile number, +86 138 0000 01xx (`CN_DEMO_PHONES` in `db/seeds/demo/personas.ts`). Outside production with no SMS provider, the code is always `000000`.
- **Rate limits.** Login allows 10 attempts per minute per IP and 20 per 5 minutes per account. The counters live in `rate_limit_buckets`, so locally `TRUNCATE rate_limit_buckets` resets them.
- **Demo tiles.** The login page shows one-click demo tiles and Users & Roles shows a role switcher only when `VITE_DEMO_PASSWORD` is set.

**Commands**

| Command | What it does |
|---|---|
| `npm run dev` / `dev:api` / `dev:all` | Vite only, local API only (`API_PORT`, default 3000), or both |
| `npm run build` | `tsc` + `vite build` → `dist/` |
| `npm run typecheck` | web (`tsconfig.json`) + api/scripts/db/shared (`tsconfig.api.json`); `typecheck:api` for the second only |
| `npm test` | vitest: unit, component and node projects. The Postgres integration suites run when `NEXUS_TEST_PG_URL` is set (§11). |
| `npm run e2e` | Playwright (§11) |
| `npm run db:migrate` / `db:migrate:status` | apply or list `db/migrations` (`-- --dry-run` also works) |
| `npm run db:seed:reference` / `db:seed:demo` | reference data (production-safe) / demo data (refused in production; `-- --no-cn` skips 绿源) |
| `npm run db:reset:local` / `db:seed:local` | local rebuild, with or without dropping |
| `npm run jobs:escalate` | daily reminders and escalation (`-- --day YYYY-MM-DD`, `-- --force`) |
| `npm run check` | test + build + `npm audit --audit-level=high` |

## 2. Configuration

The only template is `.env.local.example`. Production sets these values in the Vercel project. **F** = frontend (Vite, baked in at build time); **S** = server, scripts and seeds.

| Variable | Side | Required | Purpose / what breaks without it |
|---|---|---|---|
| `DATABASE_URL` | S | yes | Postgres (the control-plane database). Without it every API call fails and `/api/health` returns 503. |
| `JWT_SECRET` | S | yes, ≥32 chars | Signs sessions. It is also the fallback key for `MFA_ENC_KEY` and `OTP_HMAC_KEY`. |
| `ALLOWED_ORIGINS` | S | yes in prod | CORS allow-list (CSV). If it is missing in prod, the browser blocks requests and login hangs on the spinner. |
| `APP_BASE_URL` | S | recommended | Public origin used in invitation, SSO, OAuth and IM links. Defaults to `http://localhost:5173`. |
| `MIGRATE_DATABASE_URL` | S (CI) | CI secret | Direct (non-pooled) URL used by `db:migrate` / `db:seed:*` in CI (§12). |
| `MFA_ENC_KEY` | S | prod: set it | AES-256-GCM key for TOTP secrets, connector tokens and webhook secrets. |
| `DATABASE_URL_EU`, `DATABASE_URL_APAC`, `DATABASE_URL_CN` | S | optional | Regional databases. An org in a region whose URL is unset gets 503 `region_unavailable`; it is never stored elsewhere. See §6 for how far routing goes today. |
| `CRON_SECRET` | S | prod: set it | Bearer secret for the Vercel cron `/api/cron/escalate`. Without it the route refuses to run. |
| `NEXUS_JOBS_TZ` | S | optional | IANA zone that defines "today" for reminders (default `UTC`). |
| `SMS_PROVIDER`, `OTP_HMAC_KEY` | S | optional | Phone sign-in. Outside production with no provider, the demo sender is used (code `000000`). In production, an unset or unknown provider returns 503 `sms_not_configured`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | S | optional | Email (invitations, reminders). Without it only in-app notifications are sent, and the inviter copies the link. |
| `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_REDIRECT_URI` | S | optional | SAML SSO + SCIM. Without them SSO is unavailable and password login still works. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | S | optional | Anthropic AI provider (default model `claude-sonnet-4-6`). |
| `LLM_CN_BASE_URL`, `LLM_CN_API_KEY`, `LLM_CN_MODEL`, `LLM_CN_VISION_MODEL`, `LLM_CN_LABEL` | S | optional | OpenAI-compatible mainland model, used for orgs with market `cn`. |
| `AI_ENABLED` | S | optional | `false` turns AI off for the whole deployment (403 `ai_disabled`). |
| `LIVEBLOCKS_SECRET_KEY` | S | optional | Realtime presence in the disclosure editor and report builder. Create a Liveblocks project, set the key for Production and Preview, and redeploy. Without it auth returns 503 and the editors run solo. |
| `DINGTALK_*`, `FEISHU_*`, `WECOM_WEBHOOK_URL`, `NOTIFY_IM_ORG_IDS`, `NOTIFY_IM_KINDS` | S | optional | Deployment-level IM bots, used only by orgs listed in `NOTIFY_IM_ORG_IDS` that have no channels of their own. |
| `<PROVIDER>_OAUTH_CLIENT_ID` / `_SECRET` (SAP, ORACLE, WORKDAY, SALESFORCE, GCP, AZURE), `AZURE_TENANT_ID` | S | optional | Connector OAuth apps. Without them, connecting returns 503 "not configured". |
| `REPORT_FONT_DIR`, `NEXUS_OTS` | S | optional | CJK PDF fonts (default `api/_fonts`); `NEXUS_OTS=off` skips OpenTimestamps anchoring. |
| `NEXUS_TRUSTED_PROXY` | S | optional | Client-IP source for rate limits: `vercel` (default when `VERCEL=1`), `<n>` hops, or `none`. |
| `NEXUS_DB_DRIVER`, `NEXUS_PG_POOL_MAX`, `NEXUS_ALLOW_REMOTE_DB` | S | local/CI | Driver override, pool size, and the remote-DB escape hatch. |
| `DEMO_PASSWORD`, `CN_DEMO_PASSWORD` | S | optional | Demo seed passwords. |
| `API_PORT` | S (dev) | optional | Port of `npm run dev:api` (default 3000). |
| `VITE_CN_ICP`, `VITE_CN_PSB` | F | mainland build | ICP 备案号 and 公安备案号 shown in the login and public-page footer. Empty = no footer. |
| `VITE_SENTRY_DSN` | F | optional | Browser error tracking. No-op when unset. |
| `VITE_DEMO_PASSWORD` | F | demo only | Shows the demo tiles and role switcher. **Never set it in production.** |
| `VERCEL_API_URL` | F (dev) | optional | Vite `/api` proxy target. Defaults to `http://localhost:3000`. |

## 3. Architecture and structure

```
README.md            the only documentation file
src/                 the SPA
api/                 Vercel route files; `_*.ts` are shared server helpers (never routes)
shared/              isomorphic code used by src/ and api/
  access/            permissions, system roles, route permissions (the one vocabulary)
  workflow/          assignment state machine + four-eyes
  reports/           report lifecycle gates, canonical JSON, outlines (SSE / GRI), formatting
  org/               统一社会信用代码 / stock-code validation, entity levels, org slugs
  home.ts            persona-home contract
  regions.ts         data-residency regions (us, eu, apac, cn)
  phone.ts           +86 / +852 / +853 number validation
  zhHant.ts          简体 → 繁體中文（香港） conversion (OpenCC + HKEX terms)
db/                  migrations/NNNN_*.sql, migrate.ts, seed.ts, seeds/{reference,demo}
scripts/             dev-api.ts, db-reset-local.ts, jobs-escalate.ts, _env.ts (env loading + guard), backfills
e2e/                 Playwright specs
public/              self-hosted fonts, favicon, contour illustration
.github/workflows/ci.yml
vercel.json          function includes (CJK fonts), redirects, SPA fallback, daily cron
```

**Request lifecycle.** The browser calls `src/lib/api.ts`, `src/lib/orgStore.ts` or a feature's own client (for example `src/features/reports/api.ts`). These send `fetch /api/...` with `Authorization: Bearer <jwt>` and `Accept-Language`. The route runs `requirePermission(...)` (`api/_auth.ts`, vocabulary from `shared/access`), validates the body with zod, and scopes every query to the token's organisation.

**Main server modules**

| Area | Route(s) | Helpers |
|---|---|---|
| Sign-in, session | `api/auth/{login,me,register,otp,mfa/*,sso/*}.ts` | `_auth.ts`, `_session.ts`, `_mfa.ts`, `_sms.ts`, `_rateLimit.ts` |
| Platform console | `api/platform/tenants.ts`, `api/support-access.ts` | `_operator.ts` |
| Invitations, setup | `api/invitations.ts`, `api/setup-checklist.ts`, `api/users/`, `api/roles/` | `_invitations.ts`, `_setup.ts`, `_grants.ts`, `_roles.ts`, `_scope.ts` |
| Org, assignments, periods | `api/org.ts` (views + actions) | `_collection.ts`, `_collectionScope.ts`, `_ownership.ts` |
| Evidence, approvals, history | `api/workflow/index.ts` | `_approvedValues.ts` |
| Reminders | `api/cron/escalate.ts`, `scripts/jobs-escalate.ts` | `_escalation.ts`, `_notify.ts` |
| Reports | `api/reports/index.ts`, `api/reports/[id]/ixbrl.ts` | `_reportLifecycle.ts`, `_reportSources.ts`, `_reportRender.ts`, `_reportPublish.ts`, `_reportPdf.tsx`, `_reportDocx.ts`, `_ixbrl.ts` |
| Homes | `api/dashboard/home.ts` | `shared/home.ts` |
| Market settings | `api/org-settings.ts` | `_orgSettings.ts` |
| Health | `api/health.ts` | |

**SPA** (`src/`)

```
main.tsx              providers: Theme → Density → Auth → Framework → App
app/App.tsx           public pages, /login, /register?token=, the operator console surface, the tenant shell
app/routes.tsx        THE route table: PAGES (lazy), APP_ROUTES, CONSOLE_ROUTES, PUBLIC_ROUTES, REDIRECTS
app/shell/            AppShell, Sidebar, TopBar, CommandPalette, NotificationsBell, ProductTour, SetupGuide, navigation.ts
ui/                   the design system (Button, Card, Input, Select, SideSheet, StateBoundary, EmptyState, …) → ui/index.ts
components/           cross-feature widgets: CnFilingFooter, CommentThread, FrameworkBadge, JargonTooltip, JourneyBar, …
features/<area>/      admin analytics assurance auth calculators connectors data-entry disclosure green-ledger
                      home notifications onboarding platform reference-data reports tasks workflow
lib/                  api.ts, orgStore.ts, rbac.ts, fmt.ts, frameworks.ts, approvalHash.ts, collectionValues.ts, …
calculators/  data/   pure Scope 1/2/3 + PCAF math and reference factors
i18n/                 index.ts, zhTerminology.ts, en.json, zh.json, locales/{en,zh}/<area>.json
test/                 unit/, component/, node/ (real handlers + Postgres), setup.ts, server.ts (msw)
```

**Conventions**
- `ui/` primitives never fetch data and never import from `features/`, `components/` or `app/`. Import them from `src/ui` (the barrel). `ChartFrame`, `motion` and `theme` are imported by path.
- A feature imports `ui/`, `lib/`, `components/` and its own files, and never `app/shell`.
- Every user-facing string goes through `t()` (§10). Colours, spacing and motion come from CSS tokens (`src/index.css`, `ui/motion.ts`).
- No mock fallbacks and no demo toasts. A failed load shows `StateBoundary` / `EmptyState variant="error"` with a retry. The client hides what the server would refuse, and the server is always the authority.
- **Routes**: one canonical URL per page. Add the page to `PAGES` and `APP_ROUTES` in `app/routes.tsx`, and to `app/shell/navigation.ts` if it belongs in the sidebar. An old URL goes into `REDIRECTS`, pointing straight at a canonical route. `src/test/unit/routes.test.ts` enforces this.

**Canonical routes**: `/` (persona home) · `/my-tasks` · `/inbox` · `/work/calendar` · `/workflow` · `/workflow/review` · `/workflow/approval` · `/reports` · `/reports/:reportId` · `/reports/:reportId/read` · `/reports/library` · `/reports/ixbrl` · `/reports/auditor` · `/reports/ai` · `/disclosure-editor/:frameworkId` · `/data/spreadsheet` · `/data/entry/:questionId` · `/data/evidence` · `/data/connectors[/:id]` · `/data/green-ledger` · `/data/ef-library` · `/data/anomalies` · `/calculators[/scope3|/pcaf]` · `/analytics` · `/aggregator` · `/setup` · `/admin/{assignments,periods,materiality,targets,data-standard,gwp,users,scim,api-keys,system-status,audit,audit-chain}` · `/settings`. Operator: `/console`. Public: `/login`, `/register?token=`, `/forgot-password`, `/reset-password`, `/verify/:token`, `/assure/:token`, `/public/report/:token`. Logged-out visitors to any other path go to `/login`.

## 4. Database and migrations

The schema lives in `db/migrations/NNNN_name.sql`. `npm run db:migrate` (`db/migrate.ts`) applies the files in filename order:
- each file runs in its own transaction (a file can opt out with `-- nexus:no-transaction`, needed for `CREATE INDEX CONCURRENTLY`);
- each file is recorded in `schema_migrations` with a checksum, and editing an applied file is an error;
- a `pg_advisory_lock` serialises concurrent runners;
- the target is `MIGRATE_DATABASE_URL`, falling back to `DATABASE_URL`; it uses node-postgres over TCP, so Neon needs `sslmode=require`.

| Migration | What |
|---|---|
| `0000_baseline` | The pre-migration schema, captured exactly. Every statement is additive and idempotent, so it is safe on the existing production DB. |
| `0001_handler_ddl` | DDL that used to run inside handlers (materiality, user preferences). |
| `0002_access_unification` | One role model; legacy slugs mapped; `org_members.role` → FK to `roles`; `platform_operators`. |
| `0003_emission_factor_tenancy` | `emission_factors.org_id` (NULL = global). |
| `0004_assignment_workflow` | `prepared_by` / `submitted_by` / `reviewed_by` / `approved_by`, `last_transition`. |
| `0005_report_snapshot` | `report_artifacts.snapshot` / `snapshot_sha256`. |
| `0006_chain_anchor_columns` | Anchor columns for the audit chain. |
| `0101_tenancy_onboarding` | Tenant kind/status/plan/seats/licensed frameworks, USCC + stock codes, the platform org, hashed invitations, `org_setup_state`, `platform_audit_log`, `support_access_grants`. |
| `0201_collection_workflow` | Named reviewer/approver, 归口部门, `row_version`, period `data_cutoff`, evidence on the assignment, append-only `assignment_approvals` with `nexus_approval_hash()`, `assignment_reminders`, `job_runs`. |
| `0301_report_lifecycle` | `reports`, `report_sections`, `report_citations`, `report_versions`, `report_signatures`, `report_read_receipts`, `nexus_guard()`; the old `reports` table becomes `reports_legacy`. |
| `0401_cn_region` | Adds `cn` to the `organisations.region` CHECK. |
| `0402_phone_sign_in` | `users.phone` (E.164, unique) and `auth_phone_codes`. |

**Adding a migration.** Add the next number and never edit a released file. Migrations are forward-only, and Vercel rollback reverts code only, so every migration must work with the previous release (expand → deploy → contract). No request handler, script or seed runs DDL; `src/test/node/auth-hardening.test.ts` greps for it.

**Seeds.**
- `npm run db:seed:reference` (production-safe, idempotent, run by CI on every deploy) writes:
  - the permission and role catalogue from `shared/access`;
  - the global emission factors (incl. China MEE / GB/T and refrigerant GWP-100);
  - the framework catalogues (a neutral GRI 2/3/302/303/305/306/403/404/405 catalogue, ESRS, ISSB, TCFD, CDP, SEC, CA, EU Taxonomy, CN-SSE, CN-CSDS, HKEX ESG, CASS-ESG);
  - connector templates, concept mappings and the data standard.
- `npm run db:seed:demo` (`db/seeds/demo/*`) writes both demo organisations, their users, periods, assignments, routing, approvals and draft reports, plus the demo operator. It refuses `NODE_ENV=production`. A brand-new empty organisation works without any of it.
- **Backfills**: one-off scripts in `scripts/backfill-*.ts` (dry-run by default). `db:reset:local` runs them.

## 5. Roles and permissions

`shared/access` (`permissions.ts`, `roles.ts`, `index.ts`) is the single vocabulary for the API and the SPA. Permissions are `resource.action`. There are 24 tenant permissions (`dashboard.*`, `data.*`, `workflow.*`, `reports.*` incl. `reports.author` / `reports.signoff`, `admin.*`, …) and 2 platform permissions (`platform.tenants`, `platform.emission_factors`). Platform permissions can never be attached to a tenant role; they come only from a row in `platform_operators`.

| Role | 中文 | Data scope | Does |
|---|---|---|---|
| `platform_operator` | 平台运营 | platform | Nexus staff. Provisions and suspends tenants and edits the global factor library. Lands on `/console` and never sees tenant data without a support grant the tenant approved. |
| `platform_admin` | 组织管理员 | org | The tenant's administrator. Holds every tenant permission: setup, users, roles, entity tree, assignments. |
| `group_sustainability_officer` | 集团可持续发展负责人 | org | Reviews and approves figures and publishes reports. |
| `report_owner` | 报告主编 | org | Runs the report: assigns sections, reviews, freezes and publishes. Cannot approve data. |
| `board_signatory` | 董事会签署人 | org | Signs frozen report candidates (`reports.signoff`). Otherwise read-only. |
| `subsidiary_lead` | 二级单位负责人 | entity subtree | Reviews submissions from their part of the entity tree. |
| `plant_manager` | 基地负责人 | entity subtree | Site data, uploads, calculators. Reviews and assigns within the site. |
| `section_author`, `narrative_owner` | 章节撰稿人, 叙述性披露负责人 | entity subtree | Write the report sections they own (`reports.author`). |
| `data_contributor` | 数据填报人 | entity subtree | Answers assigned items and attaches supporting documents. |
| `auditor` | 审计师 | org | Read-only access to approved data, published reports and the trail. |
| `viewer` | 只读用户 | org | Read-only. |

- **System roles are read-only.** Every organisation gets them, and a tenant may add custom roles.
- **Granting a role.** A grant succeeds only when all of these hold:
  - the role belongs to the tenant;
  - its rank is at or below the granter's;
  - its permissions are a subset of the granter's;
  - the granter is not changing their own roles.

  The same rules apply to invitations, role edits, deactivation and API keys (a key can only carry standard scopes the creator holds).
- **Entity scope.** It comes from `org_members.entity_id` (written when an invitation is accepted). Entity-scoped roles see and review only their subtree (`api/_scope.ts`, `api/_collectionScope.ts`).
- **Session payload.** Login, MFA verify, register, phone sign-in and `/me` all return the same session (`api/_session.ts`): `permissions[]` (the only truth), `primaryRole`, `homeRoute`, `isPlatformOperator`, `locale`, `scope`. An empty permission list grants nothing.
- **Legacy slugs.** `admin` / `team-lead` / `analyst` map to `platform_admin` / `subsidiary_lead` / `plant_manager` (migration 0002).

## 6. Security model

- **Sessions.** Sessions are typed JWTs (`typ: session`, issuer `nexus`, audience `nexus:session`, 7 days). The MFA challenge is a separate purpose token and is never accepted as a session. Turning MFA off needs the password and a current code.
- **Active users only.** Every request checks that the user is still active, that they are still in the token's organisation, and that the tenant is not suspended (a suspended tenant gets 401; login returns 403 `tenant_suspended`).
- **Mutations.** Every mutation is validated with zod and authorised from `shared/access`. The org id comes from the session, and every foreign id is checked to belong to that organisation (otherwise 404). Writes are audited (`audit_log`; operator actions also go to `platform_audit_log`). Multi-row changes run in one transaction or one data-modifying statement, and they re-check the state they act on.
- **Four-eyes.** Whoever prepared or submitted a figure cannot review, approve or reject it, and that includes admins. Anyone who edited or submitted a report section cannot finalise it. Whoever froze a report candidate cannot sign it. Publishing needs at least two people across freeze, sign-off and publish.
- **Invitations.** Only a hash of each invitation token is stored. Invitations expire after 7 days, and resending one kills the old link. There is no open self-registration (`signup_closed`). Accepting needs consent to the terms and privacy notice (PIPL personal-information consent for `cn` orgs), recorded in the audit row.
- **Platform operators.** Nexus staff use a separate surface. In production the console requires TOTP. An operator reads tenant configuration only through a time-limited support grant (15–240 minutes) that the tenant's admin approved; the grant never includes reported values, and both sides are audited.
- **Rate limits.** Auth rate limits are stored in the database and fail closed. They trust proxy headers only behind a configured proxy (`NEXUS_TRUSTED_PROXY`). SMS codes: 60 s between sends, 5-minute lifetime, 5 wrong tries burn a code, and only an HMAC of the code is stored.
- **Data residency.** It is fixed when the operator provisions the tenant (`organisations.region`). A tenant cannot change it: `PUT /api/org-settings` answers 409 `residency_fixed`, and Settings → Market shows it as fixed. A region whose database is not configured fails closed (503 `region_unavailable`), never falling back to another region. **Limit:** only sign-in, `api/dashboard/home.ts` and `api/reports/index.ts` route by region (`getDbForToken`); every other handler uses `DATABASE_URL`. Until all handlers route, serve a region from its own deployment (§13).
- **Published reports.** The PDF, DOCX, iXBRL and the public link are all rendered from the frozen, hashed version, never from live data.
- **Secrets.** Passwords use bcrypt. TOTP secrets, connector tokens and webhook secrets are encrypted with AES-256-GCM. API keys are stored as SHA-256 and shown once. AI HTML goes through DOMPurify.
- **Database safety.** No DDL runs on request paths, and local tooling refuses production databases.

## 7. The end-to-end flow

`e2e/onboarding-flow.spec.ts`, `e2e/collection-flow.spec.ts` and `e2e/report-lifecycle.spec.ts` drive this flow in a browser.

### 7.1 The operator provisions a tenant (`/console`)
The operator (`ops@aeiforo.com` locally) opens the provision sheet. It takes the market, the names (zh and en), the 统一社会信用代码, the data region (configured regions only, with a permanence warning), the plan and seats, the licensed frameworks, and the first admin. One transaction then creates:
- the organisation and its settings (a `cn` tenant starts with AI off);
- the system roles and the 集团 root entity;
- the setup state;
- a hashed first-admin invitation;
- audit rows on both sides.

The success screen shows the invitation link. The console lists tenants with their setup progress and health flags. From the console the operator can resend the admin invitation, suspend a tenant (with a reason) or reactivate it, and request support access.

### 7.2 The admin completes the setup checklist (`/setup`)
The admin accepts the invitation at `/register?token=` (name, password, consent) and lands on the single setup checklist. Each of its seven steps is checked on the server:
1. **Profile**: legal names, USCC (GB 32100 check digit), A/H stock codes, consolidation method.
2. **Entities**: the tree, 集团 → 二级单位 → 基地.
3. **Period and frameworks**: only licensed frameworks, one period per framework, with a data cut-off date (数据截止日) no later than the deadline.
4. **Roles**: the system roles, their scope and four-eyes.
5. **Invite**: name, email, role and unit per row; a pasted list is matched by English or Chinese role name.
6. **Assign**: topics × unit × contributor (pending invitees included) × due date.
7. **Kickoff**: re-checks every gate, activates the periods, links the assignments, and sends each contributor one to-do notification.

The admin's home shows the same checklist state.

### 7.3 Invitations
`/admin/users` → Invite people. Each invitation carries a role and an entity scope. You can invite 1–50 people at once (all-or-nothing), within the seat limit, and only for roles you may grant. The ledger shows every invitation's status and lets you resend (a new token; the old link dies) or revoke it. Accepting creates the user, the role and the membership at the scoped entity, and links any assignments already made to that email.

### 7.4 Assign
`/admin/assignments` routes each disclosure item to an entity and an assignee. Each assignment also gets:
- a named reviewer and approver;
- the owning department (归口部门);
- a due date, which defaults to the period cut-off.

Bulk assignment is supported. The 催办 row action reminds the assignee (once per 24 hours).

### 7.5 Collect, review, approve (one pipeline)
There is exactly one data path: `question_assignments` submit → review → approve (`shared/workflow/assignmentFsm.ts`, enforced in `api/_collection.ts`).
- **States**: `not_started → in_progress → submitted → reviewed → approved`, or `rejected`. Return and reject need a note, which the contributor sees. Reopening an approved item needs `workflow.approve` and a reason. The last actor can undo their own decision within 10 minutes.
- **Editing**:
  - Contributors work in `/my-tasks`, `/data/entry/:id`, `/data/spreadsheet` or the disclosure editor, using Manual or Calculator entry.
  - Every edit sends the version it was based on. A stale edit gets 409 `edit_conflict` with the colleague's value.
  - Supporting documents attach to the assignment.
- **Routing**: a named reviewer or approver cannot be skipped. Otherwise, the in-scope holders of `workflow.review` / `workflow.approve` decide. The queues at `/workflow/review` and `/workflow/approval` show only the items the caller may decide.
- **Approved values**:
  - Every approval writes an immutable row in `assignment_approvals`, carrying a content hash (`sha256:`, the same in SQL, `api/_approvedValues.ts` and `src/lib/approvalHash.ts`).
  - Reopening an item supersedes its current approval, and the next approval writes a new row.
  - The fields of an approved item are frozen.
  - Reports cite these approvals (`GET /api/workflow?view=approved-values|approval`).
- **Reminders and escalation**: run daily by the Vercel cron `/api/cron/escalate` (`0 1 * * *`, `CRON_SECRET`) or `npm run jobs:escalate`. Each day's run happens once; a recipient gets at most one reminder per item per 24 hours, and locked or published periods are skipped.

  | When | Sent | To |
  |---|---|---|
  | 7 days and 1 day before the due date | due soon | the assignee |
  | Every day after the due date | overdue | the assignee |
  | ≥ 3 days overdue | escalation | the named reviewer |
  | ≥ 7 days overdue | escalation | the report owners |
  | Waiting ≥ 3 days for a decision | decision pending | the reviewer / approver |

### 7.6 Reports: from approved data to a signed, published report
A report belongs to one reporting period (`/reports`, `api/reports/index.ts`; rules in `shared/reports/lifecycle.ts`). Mainland organisations get the exchange sustainability-guideline outline; everyone else gets a GRI-referenced one. Mandatory chapters cannot be left out. The title follows the period: 《2026 年度可持续发展报告》, or 《2026 年度环境、社会及管治报告》 for an HKEX period.

1. **Write.**
   - The report owner (主编) gives each section an author, a reviewer (not the author) and a due date.
   - The author edits in `/reports/:id`. Opening a section takes a 10-minute edit lease, so only one person writes it at a time, and presence shows who is where.
   - Every save carries the revision it was based on, so nobody silently overwrites another person.
   - Figures are inserted from the Data panel as chips. A chip cites an approved value of this organisation in the same reporting year (`api/_reportSources.ts` over `api/_approvedValues.ts`); the text never stores the number itself.
2. **Live data.** Every read re-checks each citation against the source's current approval. When a source is reopened or re-approved, the citation goes stale and a finalised section drops back to 待审阅. The author updates it to the new value (更新为新数值), and the section is reviewed again.
3. **Review.** Statuses are 未开始 → 撰写中 → 待审阅 → 已退回 / 已定稿. A section cannot be submitted while a citation is unapproved or stale. Anyone who edited or submitted a section cannot finalise it.
4. **Read-through and freeze.** The owner starts the read-through. The owner and every section owner confirm they have read the current text; each receipt is bound to a reading hash. The owner then freezes the report into a candidate `v1.0-rcN`, whose content hash is the SHA-256 of its canonical JSON.
5. **Sign-off, board resolution, lock.**
   - Each designated board signatory signs that exact hash. The person who froze the candidate cannot sign.
   - The board resolution is recorded with a date that is valid, not in the future and not before the freeze, in the organisation's civil time zone (Asia/Shanghai for CN).
   - Withdrawing or rejecting the candidate voids all of its signatures, and the next candidate needs them all again.
   - Locking turns the candidate into `v1.0`.
6. **Publish.**
   - Only a locked version can be published. Publishing is refused before the board resolution date, and it needs at least two people across freeze, sign-off and publish.
   - The PDF is rendered once from the frozen version, then stored, hashed and anchored with OpenTimestamps. HKEX zh reports also get a 繁體中文（香港） edition.
   - Word, iXBRL and the public link (`/public/report/:token`) all come from the same frozen copy.
7. **Verify.** `/verify/:token` recomputes the PDF hash and the content hash, and checks every signature and the board resolution. The reader's browser also recomputes the content hash. Any tampering shows 核验未通过 / verification failed.

Each report action is checked like every other mutation (§6), and it runs in one transaction that starts with `nexus_guard(...)`. Milestones (frozen, signed, withdrawn, locked, published) are also added to the hash chain.

### 7.7 Persona homes
`/` (`src/features/home/MyDay.tsx`) renders the home for the caller's role from `GET /api/dashboard/home`. The server picks the blocks from the session's permissions alone (`shared/home.ts`):

| Block | Who gets it | Shows |
|---|---|---|
| Mine | contributors | only their own items, returned → overdue → due, with the return note |
| Review / approval queue | reviewers and approvers | only items in their scope or named to them, excluding their own; age buckets |
| Progress | report owners and admins | framework × status and entity × status heat-maps, overdue items by owner with 催办 |
| Access | admins | users, invitations, unassigned items |
| Setup | admins | the setup checklist state |
| Chapters | section authors | their sections, plus sections they review |
| Signatures | board signatories | candidates awaiting their signature, with the content hash |
| Summary | report readers | plain-language facts about the year and the report |
| Auditor | auditors | approved figures with documents, published versions, assurance requests |
| Operator | platform operators | tenant counts only |

Deadlines show the internal submission date and the nearest exchange deadline. Every link on a home opens only when the route exists and the caller may open it. The inbox (`/inbox`) shows only the caller's own notifications.

### 7.8 Assurance
Requesting assurance creates a one-shot auditor upload link (`/assure/:token`, no login). Auditors read `/reports/auditor`: approved values, per-entity lineage and an in-browser hash check. There is no assurance review workspace (PBC lists, sampling, findings) yet.

## 8. Modules

### 8.1 Disclosure editor and realtime
- **Editor**: three panes, at `src/features/disclosure/DisclosureEditor.tsx` + `editor/*`. Open it from the Disclosure library (`/reports/library`). Decisions follow the server's `can_review` / `can_approve`, and returning an item needs a note.
- **Presence**: client `src/lib/liveblocks.ts`, auth `api/liveblocks-auth.ts`. Rooms are org-scoped (`nexus:<orgId>:framework:<id>`, `nexus:<orgId>:report:<id>`), and a token grants `nexus:<orgId>:*` only.

### 8.2 Spreadsheet formulas
- **Engine**: HyperFormula, lazy-loaded (`src/lib/formulas.ts`, `features/data-entry/spreadsheet/FormulaBar.tsx`) on one `Disclosures` sheet. It supports the common functions: SUM, AVERAGE, COUNT(A/IF/IFS), SUMIF(S), MIN/MAX, ROUND, IF/AND/OR/NOT, VLOOKUP, INDEX/MATCH, and text and date functions.
- **Saving**: `TODAY()` is stamped as a literal date on save. The formula and the computed value are stored together, and reports cite values only. Errors map to Excel codes.
- **Licence**: the key is `gpl-v3`. Get a legal review before commercial distribution.

### 8.3 Calculators and PCAF
- **Scope 1/2/3**: the calculators are in `src/calculators/` (Scope 3 cat01–cat15), with the UI in `features/calculators/`. They run client-side. `api/calculators/compute.ts` re-computes only Cat 1/6/7 and returns 501 for the rest. Spend inputs are in USD, with no FX conversion.
- **PCAF**: 9 asset classes with DQ scores 1–5 (`api/pcaf/*`). **The PCAF factor tables (`src/data/pcafEmissionFactors.ts`) are illustrative placeholders; do not use them for client disclosures.**

### 8.4 Connectors
- **Live adapters**: in `api/_connectors/providers/` (registry `api/_connectors/registry.ts`). They need the customer's credentials or OAuth: SAP S/4HANA, Oracle Fusion, NetSuite, Workday, Salesforce, Snowflake, AWS Cost Explorer, GCP Billing, Azure/M365, and Generic REST.
- **Catalogue only, cannot sync**: Kingdee, Yonyou, DingTalk HR, Feishu, WeCom, Aliyun IoT, State Grid, the national carbon-market export.
- **CSV import**: `api/connectors/import` decodes UTF-8, UTF-16 and GB18030 (`src/lib/csv.ts`).
- **Storage**: tokens are encrypted at rest. Rows are upserted idempotently into `activity_data`. Sync failures are recorded on `connector_sync_runs`.

### 8.5 Report outputs: PDF, DOCX, iXBRL
- **Rendering**: `api/_reportPdf.tsx` (@react-pdf) and `api/_reportDocx.ts` render the frozen renderer input (`api/_reportRender.ts`); the dictionary is `api/_reportI18n.ts`. Noto Sans SC is bundled (`api/_fonts`, OFL, included by `vercel.json`).
- **iXBRL**:
  - The engine is `api/_ixbrl.ts` and the taxonomy `api/_ixbrlTaxonomy.ts`: 257 concepts covering ESRS, ISSB, SEC, GRI and the EU Taxonomy, with none for CN/HKEX/CASS. Facts come from the frozen citations (`api/reports/[id]/ixbrl.ts`).
  - Validation is structural only. **Do not file the output with ESMA/OAMs as is**: a certified filing needs a partner (CoreFiling, ParsePort, IRIS Carbon, Workiva).

### 8.6 Audit chain
- **Hash chain**: `api/_hashChain.ts` keeps a per-org `blockchain_records` chain, where `hash = sha256(prev + type + payload + ts)`. The event log is `audit_log` (`api/_audit.ts`).
- **UI**: `/admin/audit` and `/admin/audit-chain` verify the chain, anchor its tip through OpenTimestamps and download `.ots` receipts.

### 8.7 GDPR data export, API keys, SCIM, health
- **Export**: `GET /api/admin/export` (`admin.org`, Settings → Security) streams a zip of the organisation's data, up to 100k rows per table. It excludes password, MFA, SCIM and API-key hashes. There is no account-deletion endpoint yet.
- **API keys**: `Authorization: Bearer aei_<key>`, managed at `/admin/api-keys`. Keys carry standard scopes only (`data.view`, `data.upload`, `data.approve`, `reports.view`, `reports.create`, `analytics.view`, `workflow.view`), and only scopes the creator holds.
- **SCIM 2.0**: `api/scim/v2/*`, with tokens at `/admin/scim`.
- **Health**: `GET /api/health` (public) returns the DB status with `schemaVersion` (the latest applied migration), the integrations, the EU/APAC/CN regions and SMS. Admins see the same at `/admin/system-status`.

## 9. China edition

**Shipped**
- **Market `cn`**: set per organisation in Settings → Market (the 绿源 demo uses it). It gives a zh default locale, the Asia/Shanghai calendar, CNY, the mainland AI provider (`LLM_CN_*`), and the regulatory calendar for SSE/SZSE/BSE/HKEX. Provisioned `cn` tenants start with AI off.
- **Terminology**: full zh UI, held to the terminology and typography gate `src/i18n/zhTerminology.ts`. The gate bans 工作区, 财年/FY, 业务单元, 框架包, 「」, 证据 and others, and requires full-width punctuation plus a half-width space between Chinese and Latin text or digits. `src/test/unit/zh-terminology.test.ts` scans every zh string the product ships (more than 6,000).
- **Onboarding**: 统一社会信用代码 validation (GB 32100 check digit), A/H stock codes, consolidation method (运营控制权法 …), the entity levels 集团 → 二级单位 → 基地, 归口部门 on assignments, and 催办 reminders.
- **Reports**:
  - SSE guideline outline; titles 《YYYY 年度可持续发展报告》 / 《YYYY 年度环境、社会及管治报告》.
  - Board dates in Beijing time.
  - Chinese PDF/DOCX/iXBRL with CSAE 3101 assurance wording.
  - A 繁體中文（香港） edition for HKEX (`shared/zhHant.ts`, OpenCC cn→hk plus HKEX terms such as 持份者, 管治 and 鑒證).
- **`cn` region**: `shared/regions.ts`, labelled 中国大陆（阿里云华东 2 上海）. A `cn` org fails closed without `DATABASE_URL_CN`.
- **Filing footer**: `src/components/CnFilingFooter.tsx` shows the ICP / 公安备案 footer from `VITE_CN_ICP` / `VITE_CN_PSB` on the login and public pages; a global org's public pages hide it.
- **Phone sign-in**: phone + SMS code for +86 / +852 / +853 (`api/auth/otp.ts`, `shared/phone.ts`), with the same MFA gate as password login.
- **Privacy**: PIPL personal-information consent on accepting an invitation.
- **Data**: MEE 2023 grid factors (preferred for CN orgs), the Green Ledger (绿证 / CCER / EACs), CSV with BOM export and GB18030 import, and per-org DingTalk/Feishu/WeCom webhooks.

**Regulatory context** (as of 2026-10)
- **SSE/SZSE/BSE guidelines** (12 Apr 2024, effective 1 May 2024): mandatory for SSE 180, STAR 50, SZSE 100, ChiNext and dual-listed issuers. The first report is FY2025, due 30 Apr 2026 and board-approved. They cover 21 topics, with Scope 1+2 mandatory.
- **MOF CSDS**: the Basic Standard 财会〔2024〕17号 and Climate No.1 财会〔2025〕34号. Voluntary for now.
- **HKEX Appendix C2 Part D** (IFRS S2-based): from FY2025, with LargeCap Scope 3 from FY2026.
- **CASS-ESG 5.0**: indicators need native review. Assurance in China usually cites CSAE 3101.

**Still open in code**
- **Routing**: only sign-in, homes and reports route by region (§6). A mainland deployment must be its own stack.
- **SMS**: no adapter ships (`api/_sms.ts`), so production phone sign-in returns 503. WeCom/DingTalk/Feishu sign-in are UI stubs that say "not configured". Invitations go by email or copied link only.
- **Offshore services**: Liveblocks, OpenTimestamps, Resend and WorkOS have no mainland alternatives yet; Yjs, an RFC 3161 TSA / BSN, and DirectMail are candidates.
- **Not scanned by the zh gate**: the iXBRL taxonomy labels (`api/_ixbrlTaxonomy.ts`, which must match the taxonomy) and the demo seeds.
- **Other gaps**: spend-based Scope 3 / PCAF are in USD (no GB/T 2589 tce conversion); there is no e-seal; A+H dual mapping and the SSE 21-topic double-materiality mapping are not verified.

**Not code: legal and infrastructure** (the critical path)
1. A Chinese legal entity or licensed partner.
2. ICP 备案 + ICP operating licence.
3. Mainland hosting (Alibaba or Tencent Cloud); Vercel and Neon cannot serve the mainland.
4. MLPS 2.0 Level 3, plus PIPL/DSL compliance with data kept onshore.
5. GenAI: CAC-filed models only, with labelling. Ship CN with AI off until a model is filed.
6. Blockchain-service filing, or no Bitcoin anchoring for CN orgs.
7. An e-seal provider, 数电票 invoicing and assurance partners.
8. An annual native expert review of the CN question sets.

## 10. Internationalisation

- **Setup**: `src/i18n/index.ts` (i18next) merges the root `en.json` / `zh.json` with every `locales/<lang>/<area>.json`, which is available as `t('<area>.key')`. en is canonical, and zh-CN / zh-Hans resolve to `zh`.
- **Persistence**: the choice is stored in `localStorage` (`aeiforo_lng`) and on the server (`users.locale`). It sets `<html lang>`, which drives the CJK CSS.
- **Adding a key**: add it to en and zh in the same change; `src/test/unit/i18n-parity.test.ts` fails otherwise. zh has no `_one` plural form. Use interpolation, never concatenation.
  - zh strings must pass the rules in `src/i18n/zhTerminology.ts` (§9). A justified exception goes in `src/test/unit/zh-terminology.allowlist.ts`, with a reason.
  - Format numbers and dates with `src/lib/fmt.ts` (万/亿 in zh). Use `src/lib/itemLabel.ts` for questionnaire text (`line_item_zh`).
- **Server strings**: `api/_i18n.ts` (emails, notifications) and `api/_reportI18n.ts` (reports).

## 11. Testing

- **Vitest**: `npm test` runs three projects: `src/test/unit` and `src/test/component` (jsdom + msw), and `src/test/node`.
- **Postgres suites** run only when `NEXUS_TEST_PG_URL` points at a local Postgres. Each suite creates and drops its own throwaway database, and the demo seed is not needed. For example:
  ```bash
  NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/nexus_dev npm test
  ```
  The Postgres suites are:
  - `api-security.integration` (auth, tenancy, grants, four-eyes, frozen copies);
  - `tenancy-onboarding.integration` (provisioning, invitations, setup, support access, suspension);
  - `collection-workflow.integration` (scope, conflicts, routing, approvals and hashes, escalation);
  - `report-lifecycle.integration`;
  - `e4-home-otp.integration` (persona homes, phone sign-in).
- **Gate tests**:
  - `routes.test.ts`: one URL per page, no redirect chains, every nav link routed;
  - `i18n-parity.test.ts`;
  - `zh-terminology.test.ts`;
  - `shared-access.test.ts` (every permission used in code exists; the catalogue matches the DB);
  - `assignment-fsm.test.ts`, `report-lifecycle.test.ts`;
  - `auth-hardening.test.ts` (no DDL outside migrations, demo guards).
- **E2E**: Playwright, in `e2e/`.
  - `auth`, `health`, `accessibility` (axe, WCAG 2.1 AA critical/serious, with reduced motion), `visual`, `happy-path`;
  - `navigation`: every sidebar and admin route in en and zh, plus every legacy URL;
  - `onboarding-flow`, `collection-flow`, `report-lifecycle` (zh, 绿源);
  - `homes`: 16 personas in both orgs; 绿源 users sign in by phone.
- **Running E2E.** It needs a freshly reset, seeded stack. Run it with one worker, because login is rate-limited per IP:
  ```bash
  npm run db:reset:local && npm run dev:all
  E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test --workers=1
  ```
  - Without `E2E_DEMO_PASSWORD` the live specs skip. `E2E_LOCAL=1` lets Playwright start Vite itself (UI only).
  - `report-lifecycle` creates the 绿源 SSE report, so run `db:reset:local` before each full run.

## 12. CI and deploy

**CI** (`.github/workflows/ci.yml`)
- **`check`** runs on every PR and push, with a `postgres:16` service. It runs:
  - `npm run typecheck`;
  - `npm test` with `NEXUS_TEST_PG_URL`, so the Postgres suites run;
  - migrations and the reference seed on an empty database, twice (the second run must be a no-op), then `db:migrate:status`;
  - `npm run build`.

  E2E is not in CI yet.
- **`migrate`** runs on pushes to `main` only, after `check`, in the `production` environment. It runs `db:migrate:status` → `db:migrate` → `db:seed:reference` against `MIGRATE_DATABASE_URL`, with `NODE_ENV=production` and `NEXUS_DB_DRIVER=pg`.
  - An opt-in deploy step follows when `vars.NEXUS_DEPLOY_FROM_CI == 'true'`. It needs the `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` secrets.

**Hosting**
- **Vercel** serves the SPA and the `api/` functions (`vercel.json`). It rewrites `/api/*`, adds the SPA fallback and 301-redirects the old marketing paths to `/login`. The production domain is `nexus.aeiforo.co.uk`.
- **Cron**: `vercel.json` runs `/api/cron/escalate` daily at 01:00 UTC.
- **Health**: use `GET /api/health` for uptime checks.
- **Rollback**: Vercel instant rollback reverts code only, because migrations are forward-only (§4).
- **Troubleshooting**:
  - pages return 500: check `JWT_SECRET` / `DATABASE_URL`;
  - login hangs: check `ALLOWED_ORIGINS`;
  - the editors run solo: check `LIVEBLOCKS_SECRET_KEY`;
  - the cron returns 503: check `CRON_SECRET`.

## 13. Production cut-over checklist

Do these once, in order, before `nexus-core` reaches `main`.

1. **Migration secret.** Add the GitHub secret `MIGRATE_DATABASE_URL` (the Neon *direct*, non-pooled connection string) to the `production` environment. The `migrate` job fails without it.
2. **Make Vercel wait for migrations.** Code must never go live before its schema. Do one of these:
   - require the GitHub `CI` checks (`check`, `migrate`) to pass before Vercel promotes a `main` deployment to production;
   - turn off Vercel's automatic production deploys for `main`, then set the repo variable `NEXUS_DEPLOY_FROM_CI=true` and the three `VERCEL_*` secrets, so CI deploys after migrating.
3. **First migrate run.**
   - It applies `0000` (idempotent on the existing database), then `0001`–`0402`, then the reference seed.
   - `0301` renames the old `reports` table to `reports_legacy`.
   - The new token format signs every user out once.
4. **Server environment** (Vercel, Production):
   - Set `CRON_SECRET`; without it the daily reminders never run.
   - Set `MFA_ENC_KEY` (and, optionally, `OTP_HMAC_KEY`) to their own 32-byte secrets.
   - Confirm `ALLOWED_ORIGINS`, `APP_BASE_URL` and `RESEND_API_KEY` / `EMAIL_FROM` (invitations).
5. **Rotate the demo accounts already in production.** The old `/api/setup` created demo users with the published password `demo2026` (at least `admin@aeiforo.com`). Deactivate them, or reset their passwords and enable MFA. Also remove `VITE_DEMO_PASSWORD` from the Vercel production environment and redeploy. A query to find them:
   ```sql
   SELECT id, email, org_id, is_active FROM users WHERE email LIKE '%@aeiforo.com' OR email LIKE '%@lvyuan.example';
   ```
   `db:seed:demo` refuses production, so the demo data is never re-created there.
6. **Grant the first platform operator** (Nexus staff only), with SQL by an engineer:
   ```sql
   INSERT INTO users (id, org_id, email, name, password_hash, locale)
   VALUES (gen_random_uuid(), '00000000-0000-0000-0000-0000000a0000', '<staff email>', '<name>', '<bcrypt hash>', 'en');
   INSERT INTO platform_operators (user_id, granted_by, note) SELECT id, '<engineer>', '<ticket>' FROM users WHERE email = '<staff email>';
   ```
   The operator must enable TOTP before the console accepts their session (403 `operator_mfa_required`).
7. **SMS provider.** No SMS adapter ships, so production phone sign-in returns 503 `sms_not_configured`, and mainland users sign in with a password. To enable it, add an adapter to `ADAPTERS` in `api/_sms.ts` (e.g. Aliyun or Tencent Cloud SMS with an approved 短信模板) and set `SMS_PROVIDER`.
8. **Regional databases.** `DATABASE_URL_EU`, `DATABASE_URL_APAC` and `DATABASE_URL_CN` only make those regions provisionable and readable by sign-in, homes and reports; the other handlers still use `DATABASE_URL`. So, for now:
   - do **not** provision a tenant into a region whose data the main deployment cannot hold;
   - serve each region from its own deployment, whose `DATABASE_URL` is the regional database, and set that region's variable to the same URL;
   - a mainland stack also needs `VITE_CN_ICP` / `VITE_CN_PSB`, the `LLM_CN_*` variables (or AI off) and the legal items in §9.
9. **Smoke test after the deploy.**
   - `/api/health` shows `schemaVersion = 0402_phone_sign_in`.
   - The operator signs in to `/console`.
   - Provision a test tenant, accept the admin invitation and walk the setup checklist to kickoff.
   - Suspend the test tenant afterwards.

## 14. Status and what is not built yet

**Built** (branch `nexus-core`)
- **Tenancy and onboarding**: operator console and provisioning, suspension, consented support access, invitations end to end, and one server-checked setup checklist.
- **Collection**: one pipeline with entity scope, edit-conflict protection, named reviewer/approver, 归口部门, due dates from the cut-off, 催办 and daily escalation, and immutable hashed approvals.
- **Reports**: the report lifecycle from section authoring with live citations through freeze, sign-off, board resolution, lock, publish and verify, with frozen PDF/DOCX/iXBRL/public link and the HKEX 繁體 edition.
- **Homes and China**: persona homes for every role, the zh terminology gate, the `cn` region, the ICP footer, and phone sign-in.
- **Platform**: the migration runner with reference/demo seeds, one permission vocabulary, a hardened API, and CI that migrates before deploying.

**Not built yet**
- **Client route guard**: `APP_ROUTES` are not yet wrapped with `canAccessRoute`. The server refuses every unauthorised call and the nav hides what you cannot open, but a typed URL renders the page shell with empty or 403 data.
- **Regions**: full region routing for every handler (§6).
- **Delivery and sign-in**: a real SMS adapter; WeCom/DingTalk/Feishu sign-in and invitation delivery; per-unit admins inviting within their subtree.
- **Reports**: corrections (v1.1, superseded banner), must-fix review comments, a scan for unbound numbers, a tie-out workbook, MFA step-up on sign and publish, real TOC page numbers, and an e-seal.
- **Collection extras**: Excel RACI import, a kickoff gate on unassigned items, and watchers. Linked-data propagation between frameworks (`api/_propagate.ts`) is switched off until it can pre-fill drafts instead of writing approved values.
- **Calculations and history**: one calculation implementation in `shared/` (server Scope 3 parity, PCAF); a multi-year emissions history API for the targets pathway.
- **Assurance**: an assurance workspace (PBC, sampling, findings).
- **Account management**: account deletion (GDPR); revocable sessions. The JWT lives in `localStorage` for 7 days with no revocation; the plan is short-lived tokens with an httpOnly refresh, or a `token_version`.
- **Cleanup**:
  - `MFA_ENC_KEY` still falls back to `JWT_SECRET`;
  - some handlers can still echo raw DB errors;
  - `shared/access` `ROUTE_PERMISSIONS` still lists a few redirect-only aliases (`/dashboard`, `/admin/org`, `/admin/ef-library`, `/work/*`);
  - the legacy `data_value` / `audit_event` tables stay read-only for old rows.
- **Tooling**: no ESLint, no dead-code check, no E2E in CI, and `vercel.json` has no `maxDuration` or pinned region.
- **Known product gaps**: iXBRL is not certified, PCAF factors are illustrative, and there is no scenario analysis, transition-plan modeller, peer benchmarking, LCA/PCF or CBAM. SOC 2 and ISO 27001 have not started.

## Licence

Proprietary. © Aeiforo Ltd. All rights reserved.
