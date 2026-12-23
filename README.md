# Nexus

**Nexus · powered by Aeiforo · in partnership with SmartESG**

Nexus is a multi-tenant ESG and sustainability reporting platform. An organisation is either provisioned by Nexus staff in the operator console or created by the customer through a self-serve free trial. Its admin sets the organisation up and invites people. Contributors answer the disclosure items assigned to them, and every figure passes preparer → reviewer → approver under four-eyes. The approved figures feed one report per reporting period. That report is frozen into a hashed candidate, signed by the board, locked, published and publicly verifiable. The UI is bilingual (English / 简体中文), and there is a China edition for mainland and A+H issuers (§9).

- **Frameworks** (`src/lib/frameworks.ts`, catalogues in `db/seeds/reference/frameworks/`): GRI, CSRD/ESRS E1–E5 S1–S4 G1, ISSB IFRS S1/S2, TCFD, CDP Climate, SEC Climate, California SB 253/261, EU Taxonomy. China pack: CN-SSE (SSE/SZSE/BSE guidelines), CN-CSDS (MOF basic + climate), HKEX ESG (Appendix C2), CASS-ESG 5.0.
- **Stack**: React 18 + TypeScript SPA (Vite 8, Tailwind 3, React Router 7, TanStack Query 5, Recharts, framer-motion). The backend is Vercel serverless functions: thin route files in `api/` over domain modules in `server/`, with zod contracts shared with the SPA in `shared/`. Data is Postgres through node-postgres (Supabase in production, a local Postgres in development and CI), and files are in Supabase Storage.

Contents: [1 Run locally](#1-run-locally) · [2 Configuration](#2-configuration) · [3 Architecture](#3-architecture-and-structure) · [4 Database](#4-database-and-migrations) · [5 Roles](#5-roles-and-permissions) · [6 Security](#6-security-model) · [7 End-to-end flows](#7-end-to-end-flows) · [8 Modules](#8-modules) · [9 China edition](#9-china-edition) · [10 i18n](#10-internationalisation) · [11 Testing and UAT](#11-testing-and-uat) · [12 CI and deploy](#12-ci-and-deploy) · [13 Production cut-over](#13-production-cut-over-checklist) · [14 Status](#14-status-and-known-limitations) · [Licence](#licence)

---

## 1. Run locally

> **Local development never points at production.** `.env` holds production credentials, so never run anything with it. Local tooling (`scripts/_env.ts`) reads `.env.development.local`, and reads `.env` only when the shell already has `NODE_ENV=production`. Outside production, `db/migrate.ts`, `db/seed.ts` and every script refuse a database URL that is not on this machine unless `NEXUS_ALLOW_REMOTE_DB=1` is set, and `db:reset:local` only ever touches localhost (that flag does not override it). `vite.config.ts` and `vitest.config.ts` never read `.env` either.

Prerequisites: Node `>=22.12 <23` (`engines` in `package.json`) and Postgres 14+ on `localhost:5432` (CI and Supabase run 15).

```bash
npm install
createdb nexus_dev
cp .env.local.example .env.development.local   # set DATABASE_URL=postgresql://<you>@localhost:5432/nexus_dev and JWT_SECRET (openssl rand -hex 32)
npm run db:reset:local    # drop schema → db/migrations → reference seed → demo seed → backfills (localhost only)
npm run dev:all           # Vite http://localhost:5173 + API http://localhost:3000 (Vite proxies /api)
```

- `npm run db:seed:local` applies pending migrations and the seeds without dropping anything; `-- --no-cn` skips the Aeiforo China demo org.
- `scripts/dev-api.ts` serves `api/**` the way Vercel does and re-imports only the route file on each request. Restart `npm run dev:api` after changing anything in `server/` or `shared/`.
- **Several stacks side by side** (one per engineer or agent): values exported in the shell win over the dotenv files. Give each stack its own database and ports:
  ```bash
  createdb nexus_e2
  export DATABASE_URL=postgresql://<you>@localhost:5432/nexus_e2 API_PORT=3102 VERCEL_API_URL=http://localhost:3102
  npm run db:reset:local && npm run dev:api &
  npx vite --port 5202 --strictPort &
  ```
  For Playwright stacks also set `E2E_PORT` (the `vite preview` port, default 4173), §11.

**Demo accounts.** The password is `demo2026` for every account (or `DEMO_PASSWORD` / `CN_DEMO_PASSWORD` if set when seeding). Every tenant user lands on `/`, which renders the home for their role (§7.7).

| Organisation | Email | Role |
|---|---|---|
| Nexus Platform (operator, no tenant data) | `ops@aeiforo.com` | `platform_operator` → `/console` |
| Aeiforo Group (global, English; the public demo) | `admin@aeiforo.com` | `platform_admin` |
| | `so@aeiforo.com` | `group_sustainability_officer` |
| | `ro@aeiforo.com` | `report_owner` |
| | `board@aeiforo.com` | `board_signatory` |
| | `tl@aeiforo.com` | `subsidiary_lead` |
| | `fm@aeiforo.com` | `plant_manager` |
| | `author@aeiforo.com` | `section_author` |
| | `maya@aeiforo.com` | `data_contributor` |
| | `aud@aeiforo.com` | `auditor` |
| Aeiforo Labs (self-serve, free trial) | `trial@aeiforo-labs.example` | `platform_admin`; trial with 12 days left (trial banner) |
| Aeiforo Ventures (self-serve, trial ended) | `expired@aeiforo-ventures.example` | `platform_admin`; trial ended 3 days ago, so read-only |
| Aeiforo China Holdings Group / Aeiforo（中国）控股集团 (Aeiforo China; A+H demo, market `cn`, zh UI) | `zhou.zhenhua@aeiforo-cn.example` | `platform_admin` |
| | `wang.jing@aeiforo-cn.example` | `group_sustainability_officer` |
| | `zhang.lei@aeiforo-cn.example` | `report_owner` |
| | `qian.hui@aeiforo-cn.example` | `board_signatory` (mobile +852 5123 0202) |
| | `li.mingxuan@` / `wu.min@aeiforo-cn.example` | `subsidiary_lead` |
| | `chen.siyuan@` / `ma.xiaofeng@aeiforo-cn.example` | `plant_manager` |
| | `he.yun@aeiforo-cn.example` | `section_author` |
| | `liu.yang@` / `zhao.xue@` / `sun.lihua@` / `lin.xiaotong@aeiforo-cn.example` | `data_contributor` |
| | `huang.wei@aeiforo-cn.example` | `auditor` |

Trial dates are relative to the seeding day (`db/seeds/demo/trial-orgs.ts`, `db/seeds/demo/dates.ts`), so "12 days left" holds however old the local database is.

- **Phone sign-in.** Every Aeiforo China user has a mobile number: +86 138 0000 0100 – 0110 (`CN_DEMO_PHONES` in `db/seeds/demo/personas.ts`), 张磊 +86 138 0000 0120, 何芸 +86 138 0000 0122 and 钱慧 +852 5123 0202. In local development and CI, with no SMS provider, the code is always `000000`, and the login page shows the phone tab because `GET /api/auth/providers` answers `{ phone: true }`.
- **Rate limits.** Login allows 10 attempts per minute per IP and 20 per 5 minutes per account; the other limits are in §6. The counters live in `rate_limit_buckets`. Reset them locally with `npm run db:reset:local -- --rate-limits` (empties that table only; no migrations, no seeds).
- **Public demo.** Aeiforo Group is the public demo organisation (`organisations.is_public_demo`, migration 0506): the login page offers "Explore the demo workspace", which signs in as any of its nine personas without a password (§7.10). Every session in it is read-only, password sign-ins included, so `admin@aeiforo.com` and the other demo accounts above can look but not change anything. Use Aeiforo China or the trial organisations to try writes locally.

**Commands**

| Command | What it does |
|---|---|
| `npm run dev` / `dev:api` / `dev:all` | Vite only, local API only (`API_PORT`, default 3000), or both |
| `npm run build` / `preview` | `tsc` + `vite build` → `dist/`; serve `dist/` with `vite preview` |
| `npm run typecheck` / `typecheck:api` | web (`tsconfig.json`) + api/server/scripts/db/shared (`tsconfig.api.json`); the second only |
| `npm run lint` / `lint:baseline` / `lint:fix` | ESLint ratchet against `eslint-baseline.json` (§11) |
| `npm run format` / `format:check` | Prettier write / check |
| `npm test` / `test:unit` / `test:pg` | Vitest (§11) |
| `npm run e2e` / `e2e:stack` / `uat:stack` | Playwright (§11) |
| `npm run check` / `check:full` | typecheck + lint + unit + build + bundle budget + `npm audit --audit-level=high`; `check:full` adds `test:pg` and `e2e:stack` |
| `npm run db:migrate` / `db:migrate:status` | apply or list `db/migrations` (`-- --dry-run` also works) |
| `npm run db:seed:reference` / `db:seed:demo` | reference data (production-safe) / demo data (refused in production; `-- --no-cn` skips Aeiforo China) |
| `npm run db:reset:local` / `db:seed:local` | local rebuild, with or without dropping (`-- --rate-limits` empties the limiters only) |
| `npm run jobs:escalate` / `jobs:trial` | the daily reminder / trial jobs locally (`-- --day YYYY-MM-DD`, `-- --force` / `-- --at YYYY-MM-DD`) |
| `npm run db:verify-cutover` · `db:relabel-region` · `db:backfill-public-tokens` · `storage:setup` · `storage:backfill` | production cut-over tools (§13) |

## 2. Configuration

The only template is `.env.local.example` (copy it to `.env.development.local`). Production sets the values in the Vercel project, never from files. **F** = frontend (baked into the bundle at build time by Vite); **S** = server functions, scripts and seeds; **T** = tooling and tests only.

**Never set in production.** `VITE_DEMO_PASSWORD` (retired: nothing reads it any more, but a Vercel production build that has it still fails in `vite.config.ts` `assertDeployEnvSafe`, so a leftover value can never ship a password to browsers), `NEXUS_ALLOW_REMOTE_DB`, `DEMO_PASSWORD`, `CN_DEMO_PASSWORD`, `VITE_QUERY_DEVTOOLS`, and `SMS_PROVIDER` until an adapter exists (an unknown provider is refused). The demo seed also refuses `NODE_ENV=production`, and the demo OTP and sign-up code `000000` exist only in local development and CI: never on a deployment (`NODE_ENV=production` or any Vercel environment, previews included).

**Core**

| Variable | Side | Required | Purpose / what breaks without it |
|---|---|---|---|
| `DATABASE_URL` | S | yes | Postgres of the primary region, which is also the control plane (users, organisations, sessions, rate limits). Production: the Supabase transaction pooler, port 6543. Without it every API call fails and `/api/health` answers 503. |
| `PRIMARY_DATA_REGION` | S | prod: `apac` | The data-residency region whose database is `DATABASE_URL` (`us`, `eu`, `apac` or `cn`; default `us`; anything else is a configuration error). Production runs in Singapore: `apac`. |
| `JWT_SECRET` | S | yes, ≥ 32 chars | Signs sessions and purpose tokens. Outside production it is also the fallback for `MFA_ENC_KEY` and `OTP_HMAC_KEY`. |
| `MFA_ENC_KEY` | S | yes in prod, ≥ 32 chars | AES-256-GCM key for TOTP secrets, connector credentials and webhook URLs. Required in production and independent of `JWT_SECRET`. A deployment that never set it encrypted with `JWT_SECRET`: set `MFA_ENC_KEY` to that old `JWT_SECRET` value first (`server/platform/crypto.ts`). |
| `ALLOWED_ORIGINS` | S | yes in prod | CORS allow-list (CSV, fully qualified). Outside production the local Vite origins are added. If it is missing in production the browser blocks requests and login hangs. |
| `APP_BASE_URL` | S | yes in prod (https) | The only source of public links (invitations, SSO, OAuth callbacks, report QR codes, emails). Production without an https value answers 503 `config_missing`; elsewhere it defaults to `http://localhost:5173`. |
| `CRON_SECRET` | S | yes in prod | Bearer secret for the Vercel crons `/api/cron/escalate` and `/api/cron/trial`. Without it both answer 503 `cron_not_configured`. |
| `DATABASE_CA_CERT` | S | recommended | Supabase's CA certificate (PEM; `\n` escapes allowed). With it and `sslmode=verify-full` (or `verify-ca`) in the URL the server certificate is verified; without it `sslmode=require` encrypts but does not authenticate. Also a CI secret for the migrate job. |
| `NEXUS_PG_POOL_MAX` | S | optional | Connections per function instance (default 3 for remote databases, 10 locally). Keep the Supabase pooler size above instances × this value. |
| `MIGRATE_DATABASE_URL` | S (CI) | CI secret | Session connection (Supabase session pooler or direct host, port 5432) for `db:migrate` / `db:seed:*`; the migrate job refuses port 6543 (§12). Falls back to `DATABASE_URL`. |
| `DATABASE_URL_US`, `DATABASE_URL_EU`, `DATABASE_URL_APAC`, `DATABASE_URL_CN` | S | optional | Databases of the regions other than the primary (the primary's own variable is `DATABASE_URL`). An organisation in a region whose URL is unset gets 503 `region_unavailable`; it is never served from another region. |

**Storage, email and sign-up**

| Variable | Side | Required | Purpose |
|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | S | yes in prod | Supabase Storage for evidence files and published PDFs (private buckets `evidence` and `report-artifacts`, created by `npm run storage:setup`). Server-side only: never prefix them with `VITE_`. Must be the same project and region as `DATABASE_URL`. Unset = bytes stay in the database (local, CI, mainland). |
| `MS_GRAPH_TENANT_ID`, `MS_GRAPH_CLIENT_ID`, `MS_GRAPH_CLIENT_SECRET`, `MS_GRAPH_SENDER` | S | yes in prod (or SMTP) | Primary email provider: Microsoft 365 through the Graph API with an Entra app registration (application permission `Mail.Send`, admin consent). Works when the tenant's Security Defaults block SMTP AUTH, and stores no mailbox password. `MS_GRAPH_SENDER` is the mailbox to send as; it defaults to the address in `EMAIL_FROM` (`server/notify/graphMail.ts`). Used for invitations, sign-up codes, password reset, reminders, trial notices and full-platform requests. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | S | optional | Used when Graph is not configured. Microsoft 365: `smtp.office365.com`, port 587, `SMTP_SECURE=false` (STARTTLS). The mailbox needs Authenticated SMTP enabled (otherwise `535 5.7.139`). Tenants with Security Defaults refuse it. |
| `EMAIL_FROM` | S | recommended | From header. With Graph its address is the sending mailbox unless `MS_GRAPH_SENDER` is set; with SMTP it must be `SMTP_USER` or a mailbox it may send as (defaults to `SMTP_USER`). |
| `RESEND_API_KEY` | S | optional | Alternative provider, used only when neither Graph nor `SMTP_HOST` is configured. With no provider, mail is logged and not sent; production sign-up then answers 503 `email_not_configured`. |
| `SALES_NOTIFY_EMAIL` | S | yes in prod | Comma list of Aeiforo sales inboxes told about every "Request full platform". Unset: the request is still saved and listed in `/console`, and production logs an error. |
| `SIGNUP_REGION` | S | optional | Region of self-serve organisations. Defaults to `PRIMARY_DATA_REGION`; another region is accepted only when its `DATABASE_URL_<REGION>` is the same database, otherwise sign-up answers 503 `region_unavailable`. |
| `NEXUS_JOBS_TZ` | S | optional | IANA zone that defines "today" for reminders (default `UTC`). |

**Sign-in, AI, collaboration and notifications**

| Variable | Side | Required | Purpose |
|---|---|---|---|
| `PUBLIC_DEMO` | S | optional | `off` hides "Explore the demo workspace" on that deployment: `GET /api/auth/demo` answers `{ enabled: false }` and `POST` answers 404 `demo_unavailable`. The demo organisation stays read-only either way. Default: on whenever an organisation has `is_public_demo` (§7.10). |
| `SMS_PROVIDER`, `OTP_HMAC_KEY` | S | optional | Phone sign-in. No adapter ships (§14), so leave `SMS_PROVIDER` unset. In local development and CI the demo sender is used (code `000000`); on any deployment, previews included, phone sign-in is off and the login page hides it. `OTP_HMAC_KEY` (≥ 32 chars) keys the stored code HMAC and falls back to `JWT_SECRET`. |
| `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_REDIRECT_URI` | S | optional | SAML SSO and SCIM through WorkOS. The redirect URI defaults to `${APP_BASE_URL}/api/auth/sso/callback`. Without them SSO is unavailable and password login still works. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | S | optional | Anthropic provider for every AI feature (default model `claude-opus-5-5`, set in `server/ai/providers/anthropic.ts`). An override must be a Claude 4.6-generation model or later: requests use structured outputs and `output_config.effort`, and never send `temperature` or a forced tool choice. |
| `LLM_CN_BASE_URL`, `LLM_CN_API_KEY`, `LLM_CN_MODEL`, `LLM_CN_VISION_MODEL`, `LLM_CN_LABEL` | S | optional | OpenAI-compatible mainland model (Qwen on DashScope, DeepSeek, …), used for organisations with market `cn`. The model must support Chat Completions tool calling and streaming for the assistant; `LLM_CN_VISION_MODEL` is needed for image evidence and scanned PDFs. |
| `AI_ENABLED` | S | optional | `false` turns AI off for the whole deployment (403 `ai_disabled`). |
| `AI_DAILY_TOKEN_BUDGET` | S | optional | Tokens (input + output + cache reads) one organisation may spend on AI per UTC day; default 2,000,000, `unlimited` removes the cap. `org_settings.ai_daily_token_budget` overrides it for one organisation. Over budget: 429 `ai_budget_exceeded` until 00:00 UTC. |
| `PUBLIC_DEMO_AI`, `PUBLIC_DEMO_AI_DAILY_TOKEN_BUDGET` | S | optional | `PUBLIC_DEMO_AI=on` lets public-demo visitors use the read-only assistant (nothing else); off by default. The second is the daily token budget shared by all demo visitors (default 250,000). |
| `LIVEBLOCKS_SECRET_KEY` | S | optional | Realtime presence in the disclosure editor and report builder. Without it `/api/liveblocks-auth` answers 503 and the editors work solo. |
| `DINGTALK_WEBHOOK_URL`, `DINGTALK_WEBHOOK_SECRET`, `FEISHU_WEBHOOK_URL`, `FEISHU_WEBHOOK_SECRET`, `WECOM_WEBHOOK_URL`, `NOTIFY_IM_ORG_IDS`, `NOTIFY_IM_KINDS` | S | optional | Deployment-level IM group bots, used only for organisations listed in `NOTIFY_IM_ORG_IDS` that have no channels of their own (organisations normally configure their own in Settings). |
| `REPORT_FONT_DIR`, `NEXUS_OTS` | S | optional | CJK PDF fonts (default `api/_fonts`); `NEXUS_OTS=off` skips OpenTimestamps anchoring. |
| `NEXUS_TRUSTED_PROXY` | S | optional | Client-IP source for rate limits: `vercel` (default when `VERCEL=1`), `<n>` trusted hops, or `none`. |
| `SENTRY_DSN` | S | optional | Only read by `/api/health` to report Sentry as configured (as is `VITE_SENTRY_DSN`). |

**Connectors.** Aeiforo registers one OAuth app with each provider. The Connectors page offers "Connect" only for providers whose OAuth configuration is complete (`oauthClient` in `server/connectors/index.ts`); otherwise the provider gets no card.

| Provider | Variables |
|---|---|
| SAP S/4HANA Cloud | `SAP_OAUTH_CLIENT_ID`, `SAP_OAUTH_CLIENT_SECRET`, `SAP_OAUTH_URL` (the subaccount's XSUAA base URL) |
| Oracle Fusion ERP Cloud | `ORACLE_OAUTH_CLIENT_ID`, `ORACLE_OAUTH_CLIENT_SECRET`, `ORACLE_IDCS_URL` (the IDCS identity domain) |
| Workday | `WORKDAY_OAUTH_CLIENT_ID`, `WORKDAY_OAUTH_CLIENT_SECRET`, `WORKDAY_OAUTH_URL` (the tenant's OAuth base) |
| Salesforce | `SALESFORCE_OAUTH_CLIENT_ID`, `SALESFORCE_OAUTH_CLIENT_SECRET` |
| Google Cloud Billing | `GCP_OAUTH_CLIENT_ID`, `GCP_OAUTH_CLIENT_SECRET` |
| Microsoft Azure / M365 | `AZURE_OAUTH_CLIENT_ID`, `AZURE_OAUTH_CLIENT_SECRET` |

The three base-URL variables are https URLs of one customer's identity service, so a deployment connects one SAP, Oracle or Workday tenant at a time.

**Frontend (Vite)**

| Variable | Side | Required | Purpose |
|---|---|---|---|
| `VITE_SENTRY_DSN` | F | optional | Browser error tracking; no-op when unset. |
| `VITE_CN_ICP`, `VITE_CN_PSB` | F | mainland build | ICP 备案号 and 公安备案号 shown in the login and public-page footer. Empty = no footer. |
| `VITE_DEMO_PASSWORD` | F | never | Retired (the public demo needs no password, §7.10). Nothing reads it; a production build that has it fails. |
| `VITE_QUERY_DEVTOOLS` | F | dev only | `1` loads the TanStack Query devtools in `npm run dev`. |
| `VERCEL_API_URL` | F (dev) | optional | Target of the Vite `/api` proxy (`dev` and `preview`). Default `http://localhost:3000`. |

**Tooling and tests (T)**: `API_PORT` (dev API port, default 3000), `NEXUS_ALLOW_REMOTE_DB` (lets local tooling use a remote database; never on Vercel), `DEMO_PASSWORD` / `CN_DEMO_PASSWORD` (demo seed), `SOURCE_DATABASE_URL` / `TARGET_DATABASE_URL` (`db:verify-cutover`), `RELABEL_DATABASE_URL` (`db:relabel-region`), `NEXUS_TEST_PG_URL`, `E2E_BASE_URL`, `E2E_STACK`, `E2E_LOCAL`, `E2E_PORT`, `E2E_DEMO_PASSWORD`, `PW_CHANNEL`, `UAT`, `UAT_REPORT`, `UAT_SHOTS` (§11). Vercel sets `VERCEL`, `VERCEL_ENV`, `VERCEL_REGION` and `VERCEL_GIT_COMMIT_SHA` itself.

## 3. Architecture and structure

```
README.md            the only documentation file
api/                 Vercel route files ONLY: each is a thin defineRoute()/route() over server/; api/_fonts holds the CJK PDF fonts
server/              all server code, by domain (never a route)
  http/              route.ts (the kernel), context, errors, cors, validate, registry (view/action registries), session, ip, log, download
  auth/              principal (who is calling), tokens, signIn, password, mfa, sso, ssoExchange, scim, signupRepo, sessionUser
  access/            grants, roles, entity scope
  tenancy/           provision, operator, subscription, fullPlatform, trialNotices, orgSettings
  collection/        assignment pipeline, scope, ownership, approvedValues, evidence, escalation, periodYear, propagate (off)
  reports/           lifecycle, actions, views, public, sources, render, pdf, docx, ixbrl, ixbrlTaxonomy, i18n, fonts, publish, generator
  platform/          db (region routing), pgSql (driver), storage, rateLimit, audit, appUrl, crypto, health, publicTokens,
                     uploadSweep, regionRelabel, tenants/ (operator console registry)
  notify/            notify, email (SMTP / Resend), sms, channels, webhooks
  org/               the /api/org registry: actions/{entities,members,assignments,periods,targets,…}.ts
  …                  admin, ai, analytics, audit, billing, collab, connectors, dashboard, data, export, i18n,
                     invitations, ledger, materiality, pcaf, roles, setup, users, workflow
shared/              isomorphic code imported by src/ and server/ (imports neither)
  contracts/         zod request schemas and response types: auth, billing, org, reports, system, workflow
  access/            permissions, system roles, route permissions (the one vocabulary)
  workflow/          assignment state machine + four-eyes, approval-hash canonical form
  reports/           report lifecycle gates, canonical JSON, outlines (SSE / GRI), formatting
  calc/              Scope 3 and PCAF arithmetic (one copy for browser and server)
  org/               统一社会信用代码 / stock-code validation, entity levels, org slugs
  home.ts            persona-home contract         regions.ts   data-residency regions (us, eu, apac, cn)
  subscription.ts    trial state (subscriptionOf)  signup.ts    sign-up rules
  phone.ts           +86 / +852 / +853 numbers     zhHant.ts    简体 → 繁體中文（香港） (OpenCC + HKEX terms)
  csv.ts, escape.ts  CSV and HTML/XML escaping
src/                 the SPA (below)
db/                  migrations/NNNN_*.sql, migrate.ts, seed.ts, seeds/{reference,demo}
scripts/             dev-api, db-reset-local, _env (env loading + guard), jobs-escalate, jobs-trial, lint-ratchet,
                     bundle-budget, cut-over tools (verify-cutover, relabel-region, backfill-public-tokens,
                     supabase-setup, backfill-storage) and one-off backfills
e2e/                 Playwright specs; e2e/uat/ holds the user-acceptance journeys
public/              brand/ (logo files), fonts/, illustrations/, favicon.svg
.github/workflows/ci.yml
vercel.json          region sin1, function limits, security headers, redirects, SPA fallback, crons
```

**Request lifecycle.** The SPA calls `request()` in `src/lib/http/client.ts`, the only `fetch` in the app. It sends `Authorization: Bearer <session>` and `Accept-Language`, retries idempotent GETs on network errors and 502/503/504, refreshes once on 401 (`POST /api/auth/refresh`) and replays the call, and emits a `trial_expired` event on 402 and a `demo_read_only` event on 403 `demo_read_only`. Every route file exports `defineRoute({...})` or `route({ auth }).get(...).post(...)` from `server/http/route.ts`, which runs, in order:

1. `X-Request-Id` and CORS; `OPTIONS` → 204; an unknown method → 405.
2. The endpoint's rate limits (before authentication, so they also protect sign-in).
3. Authentication by mode:
   - `public`: nobody; `ctx.db` is the primary database.
   - `session`: a session JWT, or an API key when the endpoint names a permission. `server/auth/principal.ts` checks that the user is active and still in the token's organisation, that the organisation is not suspended, and that the token's `tv` matches `users.token_version`.
   - `operator`: a session with `platform.tenants` in the platform organisation, plus TOTP in production.
   - `cron`: `Authorization: Bearer $CRON_SECRET`, compared in constant time.
4. Every listed permission (otherwise 403 `forbidden` with `required`).
5. The read-only gate (`server/http/readOnly.ts`): in an expired trial a mutation outside the read-only allow-list → 402 `trial_expired` (§7.9); in the public demo a mutation outside the demo allow-list → 403 `demo_read_only` (§7.10).
6. Query and body parsed with the endpoint's zod schemas → 400 `invalid_query` / `invalid_body`.
7. The handler. `ctx.sql` is the organisation's region database and `ctx.db` the primary (control plane). Its return value is the response.
8. Anything thrown goes through `server/http/errors.ts`: `{ error (localised), code, …details }`, Postgres SQLSTATEs mapped, and anything unexpected logged with the request id and answered 500 `server_error` with the `requestId`. No raw error text reaches a client.

One URL with many operations (`/api/org`, `/api/workflow`, `/api/reports`, `/api/platform/tenants`, `/api/blockchain`) dispatches to a registry (`server/http/registry.ts`): every view or action entry declares a permission rule and a zod schema. `src/test/node/registry-contract.org.test.ts`, `src/test/node/registry-contract.lifecycle.test.ts` and `src/test/node/permission-catalogue.test.ts` check every entry.

**Main areas**

| Area | Routes | Server |
|---|---|---|
| Sign-in, session | `api/auth/{login,me,refresh,sessions,providers,otp,register,signup,forgot-password,reset-password,demo}.ts`, `api/auth/mfa/*`, `api/auth/sso/*` | `server/auth/`, `server/platform/rateLimit.ts` |
| Operator console | `api/platform/tenants.ts`, `api/platform/upgrade-requests.ts`, `api/support-access.ts` | `server/platform/tenants/`, `server/tenancy/` |
| Trial and full platform | `api/billing.ts`, `api/cron/trial.ts` | `server/billing/`, `server/tenancy/fullPlatform.ts`, `server/tenancy/trialNotices.ts` |
| Invitations, setup, users, roles | `api/invitations.ts`, `api/setup-checklist.ts`, `api/users/`, `api/roles/` | `server/invitations/`, `server/setup/`, `server/users/`, `server/roles/`, `server/access/` |
| Org, assignments, periods | `api/org.ts` (views + actions) | `server/org/`, `server/collection/` |
| Evidence, approved values, history | `api/workflow/index.ts` | `server/workflow/`, `server/collection/` |
| Reminders | `api/cron/escalate.ts`, `scripts/jobs-escalate.ts` | `server/collection/escalation.ts`, `server/notify/` |
| Reports | `api/reports/index.ts`, `api/reports/[id]/ixbrl.ts`, `api/ixbrl/*` | `server/reports/` |
| Homes | `api/dashboard/home.ts` | `server/dashboard/home.ts`, `shared/home.ts` |
| Settings | `api/org-settings.ts`, `api/org-webhooks.ts`, `api/admin/*` | `server/tenancy/orgSettings.ts`, `server/notify/` |
| Health | `api/health.ts` | `server/platform/health.ts` |

**SPA** (`src/`)

```
main.tsx              MotionConfig → QueryClientProvider → Theme → Density → Auth → Framework → App (after initI18n)
app/                  App.tsx (public pages, /login, /signup, /register, console surface, tenant shell),
                      routes.tsx (THE route table: PAGES, APP_ROUTES, CONSOLE_ROUTES, PUBLIC_ROUTES, REDIRECTS),
                      RouteGuard.tsx (403 page via shared/access), Forbidden, NotFound, ErrorBoundary
app/shell/            AppShell, Sidebar, TopBar, CommandPalette, NotificationsBell, ProductTour, SetupGuide, ShellBanner, navigation.ts
ui/                   the design system, barrel ui/index.ts (below)
components/           cross-feature widgets (below)
features/<area>/      admin analytics assurance auth calculators connectors data-entry disclosure green-ledger home
                      notifications onboarding platform reference-data reports subscription tasks workflow;
                      each with api.ts (endpoints) + queries.ts (TanStack Query keys and hooks)
lib/http/client.ts    the only fetch; ApiError { status, code, requestId }
lib/session/          token store (the only code that touches aeiforo_token), AuthProvider, useAuth
lib/api/              cross-feature endpoint clients (auth, org, users, assignments, collection, …)
lib/queries/          queryClient, query keys, shared hooks (useEntities, useMembers, usePeriods, useOrgSettings, …)
lib/                  routeAccess.ts, fmt.ts, frameworks.ts, approvalHash.ts, formulas.ts, formulaEngine.ts, liveblocks.ts, csv.ts, …
calculators/  data/   Scope 1/2/3 and PCAF calculators, reference factors (PCAF tables re-exported from shared/calc)
i18n/                 index.ts (lazy per-language bundles), bundles/, zhTerminology.ts, zhSpacing.ts, en.json, zh.json, locales/{en,zh}/<area>.json
test/                 unit/, component/ (jsdom + msw), node/ (real handlers, Postgres), setup.ts, server.ts (msw handlers)
```

- **`src/ui/`**: Avatar, AvatarStack, Badge, Banner, BrandLockup, BulkActionBar, Button, ButtonLink, Card, ChartFrame, Check, ChoiceCard, CodeInput, ConfirmSheet, DataTable, DeltaBar, DetailList, Dialog, EmptyState, Field, FileDropZone, HashValue, IconButton, IconTile, Illustration, Input, Kbd, LifecycleStepper, Menu, MeterList, MultiSelectFilter, NumberTicker, PageHeader, Progress, ProgressRing, RowActions, SealCheck, SearchField, Section, SectionHeader, SegmentedControl, Select, SideSheet, Skeleton, Sparkline, SplitBar, StatLedger, StatTile, StateBoundary, StatusPill, StepRail, Switch, Tabs, ThemeToggle, Toaster, Tooltip; `NexusLogo.tsx` (`NexusMark`, `NexusLogo`: the product mark, drawn in code) and `AnimatedIcons.tsx` (`AnimatedCheck`, `AnimatedArrow`, `LoadingMark`); plus `motion.ts`, `theme.tsx`, `toast.ts`, `useCountdown.ts` and `rowFocus.ts`.
- **Look**: dark is the default colour mode (`src/ui/colorMode.ts` and the inline script in `index.html` share one rule: only a stored choice of light, dark or "follow the system" changes it; editing that script means a new CSP hash in `vercel.json`). Jade green is the single accent (`--color-accent*` in `src/index.css`); icons are lucide at a 1.5 stroke. Fonts are self-hosted in `public/fonts`: Geist, Geist Mono, Nexus Serif, and for Chinese Nexus Sans SC (a Noto Sans SC subset, OFL 1.1, fourteen `unicode-range` slices, about 1.9 MB in total of which a Chinese session downloads the two UI slices, 280 KB, and a further 95–165 KB slice only when user content needs a character outside them; other languages download none). Rebuild it with `scripts/build-zh-font.py` when the Chinese text changes a lot.
- **`src/components/`**: AiLabel, CnFilingFooter, CommentThread, FrameworkBadge, InvitationList, InviteComposer, JargonTooltip, JourneyBar, LanguageSwitch, MfaSection, SavedViewsBar, SetupGuard, StepFrame; `factors/` (emission-factor forms and provenance), `notifications/`, `public/` (PublicFrame, LangSegment), `settings/` (SignOutEverywhere, primitives), `shared/` (ReasonDialog, ReturnedNote, RevokeButton, RolePicker, SaveStatus, ScopeTag, WaitingAge), `value-entry/` (the value-entry panel).

**Conventions** (enforced by `eslint.config.js` and the gate tests)
- `src/` never imports `api/`, `server/`, `db/` or `scripts/`, and server code never imports `src/`; shared logic goes to `shared/`, which imports neither.
- `ui/` primitives never fetch and never import `features/`, `components/` or `app/`. A feature imports `ui/`, `lib/`, `components/`, `shared/` and its own files, never another feature and never `app/`.
- Route files hold no SQL and no hand-rolled auth, CORS or error responses (`src/test/node/server-route-contract.test.ts`). No handler, script or seed runs DDL (`src/test/node/auth-hardening.test.ts`).
- Data in pages comes from TanStack Query hooks in the feature's `queries.ts`; a page renders loading, empty and error states through `StateBoundary` / `EmptyState`. No mock fallbacks and no demo toasts. The client hides what the server would refuse; the server is always the authority.
- Every user-facing string goes through `t()` (§10). Colours, spacing and motion come from CSS tokens (`src/index.css`, `src/ui/motion.ts`).
- **Routes**: one canonical URL per page. Add the page to `PAGES` and `APP_ROUTES` in `src/app/routes.tsx`, its permission to `ROUTE_PERMISSIONS` in `shared/access`, and the page to `src/app/shell/navigation.ts` if it belongs in the sidebar. An old URL goes into `REDIRECTS`, pointing straight at a canonical route (`src/test/unit/routes.test.tsx`).
- Prettier (`.prettierrc.json`: no semicolons, single quotes, trailing commas, width 120) formats everything except `README.md`; `.git-blame-ignore-revs` is for the one-shot reformat commit.

**Canonical routes**: `/` (persona home) · `/my-tasks` · `/inbox` · `/work/calendar` · `/workflow` · `/workflow/review` · `/workflow/approval` · `/reports` · `/reports/:reportId` · `/reports/:reportId/read` · `/reports/library` · `/reports/ixbrl` · `/reports/auditor` · `/reports/ai` · `/disclosure-editor/:frameworkId` · `/data/spreadsheet` · `/data/entry/:questionId` · `/data/evidence` · `/data/connectors[/:id]` · `/data/green-ledger` · `/data/ef-library` · `/data/anomalies` · `/calculators[/scope3|/pcaf]` · `/analytics` · `/aggregator` · `/setup` · `/admin/{assignments,periods,materiality,targets,data-standard,gwp,users,scim,api-keys,system-status,audit,audit-chain}` · `/settings` · `/settings/workspace-access` · `/future` (Future Reporting, beta: a guided preview of AI-led reporting on sample data only; open to every member, no writes, no AI calls; `src/features/future`). Operator: `/console`. Public: `/login`, `/signup`, `/signup/verify`, `/register?token=`, `/forgot-password`, `/reset-password`, `/verify/:token`, `/assure/:token`, `/public/report/:token`. Logged-out visitors to any other path go to `/login`; a signed-in user who may not open a route gets the 403 page (`src/app/RouteGuard.tsx`).

## 4. Database and migrations

The schema lives in `db/migrations/NNNN_name.sql`. `npm run db:migrate` (`db/migrate.ts`) applies the files in filename order:
- each file runs in its own transaction together with its row in `schema_migrations(version, checksum, applied_at, duration_ms)`; a file whose first line is `-- nexus:no-transaction` opts out (needed for `CREATE INDEX CONCURRENTLY`);
- an applied file whose contents changed is an error (checksum mismatch): write a new migration;
- a session `pg_advisory_lock` serialises concurrent runners;
- **RLS gate**: from `0501_supabase_platform` on, every table in schema `public` must have row-level security enabled when a migration finishes, or that migration fails and is rolled back. A new table needs `ALTER TABLE … ENABLE ROW LEVEL SECURITY` in the same file;
- the target is `MIGRATE_DATABASE_URL`, falling back to `DATABASE_URL`. A non-local database is refused unless `NODE_ENV=production` or `NEXUS_ALLOW_REMOTE_DB=1`. On Supabase it must be a session connection (port 5432). TLS follows `sslmode` and `DATABASE_CA_CERT` exactly like the app;
- `-- --status` lists applied and pending files, and `-- --dry-run` prints what would run.

| Migration | What |
|---|---|
| `0000_baseline` | The pre-migration schema, captured exactly. Every statement is additive and idempotent, so it is safe on a database built by the old `/api/setup`. |
| `0001_handler_ddl` | DDL that used to run inside handlers (materiality, user preferences). |
| `0002_access_unification` | One role model; legacy slugs mapped; `org_members.role` → FK to `roles`; `platform_operators`. |
| `0003_emission_factor_tenancy` | `emission_factors.org_id` (NULL = global library). |
| `0004_assignment_workflow` | `prepared_by` / `submitted_by` / `reviewed_by` / `approved_by`, `last_transition`. |
| `0005_report_snapshot` | `report_artifacts.snapshot` / `snapshot_sha256`. |
| `0006_chain_anchor_columns` | Anchor columns for the audit chain. |
| `0101_tenancy_onboarding` | Tenant kind/status/plan/seats/licensed frameworks, USCC + stock codes, the platform org, hashed invitations, `org_setup_state`, `platform_audit_log`, `support_access_grants`. |
| `0201_collection_workflow` | Named reviewer/approver, 归口部门, `row_version`, period `data_cutoff`, evidence on the assignment, append-only `assignment_approvals` with `nexus_approval_hash()`, `assignment_reminders`, `job_runs`. |
| `0301_report_lifecycle` | `reports`, `report_sections`, `report_citations`, `report_versions`, `report_signatures`, `report_read_receipts`, `nexus_guard()`; the old `reports` table becomes `reports_legacy`. |
| `0401_cn_region` | Adds `cn` to the `organisations.region` CHECK. |
| `0402_phone_sign_in` | `users.phone` (E.164, unique) and `auth_phone_codes`. |
| `0501_supabase_platform` | RLS on every public table (no policies: the app connects as the table owner); `anon` / `authenticated` / `service_role` lose every privilege, including default privileges (skipped where those roles do not exist); `EXECUTE` on the app's functions revoked from PUBLIC; `evidence.storage_path` and `report_artifacts.pdf_storage_path` (a file's bytes in one place only). |
| `0502_self_serve_trial` | `organisations.signup_source`, `trial_started_at`, `trial_ends_at`; `signup_verifications`, `upgrade_requests` (at most one open per org), `trial_notices`. |
| `0503_server_hardening` | `users.token_version` (session revocation); `assurance_requests.statement_storage_path`. |
| `0504_upload_intents` | `storage_upload_intents`: signed direct uploads until they are confirmed; swept after 24 h. |
| `0505_token_routing` | `public_token_index` (SHA-256 of every public token → organisation, so public links route to the right region; backfilled for the database it runs on) and `sso_exchange_codes` (one-time SSO codes). |
| `0506_public_demo` | `organisations.is_public_demo`: at most one organisation (partial unique index), always a tenant with no trial end (check constraint). Marks Aeiforo Group (`00000000-0000-0000-0000-000000000001`) where it exists; the demo seed marks it too. |
| `0507_supabase_advisors` | Clears the Supabase advisor warnings: a fixed `search_path` on the four integrity functions (`nexus_hash_field`, `nexus_approval_hash`, `nexus_approvals_guard`, `nexus_guard`) and drops three duplicate indexes left by `0000_baseline`. No data changes. |
| `0508_ai_platform` | AI as a metered, cited capability: `ai_usage` (one row per AI request: feature, provider, model, tokens, outcome; the daily token budget sums it), `org_settings.ai_daily_token_budget`, `ai_drafts` and `ai_draft_insertions` (drafts with their citations, and the report blocks that hold AI-generated text), `ai_review_summaries` (one per assignment version and language) and `ai_gap_analyses.question_hash` (the cached answer belongs to its question). RLS on every new table. |

**Adding a migration.** Take the next number and never edit a released file. Migrations are forward-only and Vercel rollback reverts code only, so every migration must work with the previous release (expand → deploy → contract). Enable RLS on every new table. No request handler, script or seed runs DDL.

**Seeds.**
- `npm run db:seed:reference` (production-safe, idempotent, run by CI after every migrate) writes:
  - the permission and role catalogue from `shared/access`;
  - the global emission factors (incl. China MEE / GB/T and refrigerant GWP-100);
  - the framework catalogues (GRI, ESRS, ISSB, TCFD, CDP, SEC, California, EU Taxonomy, CN-SSE, CN-CSDS, HKEX ESG, CASS-ESG);
  - connector templates, concept mappings and the data standard.
- `npm run db:seed:demo` (`db/seeds/demo/*`) writes the demo operator, Aeiforo Group, Aeiforo China (unless `--no-cn`) and the two trial organisations, with users, entity trees, periods, assignments, routing, approvals and draft reports. Dates are relative to the seeding day. It refuses `NODE_ENV=production`. A brand-new empty organisation needs none of it.
- **Backfills**: `scripts/backfill-period-years.ts` and `scripts/backfill-data-value-org.ts` (dry-run by default; `db:reset:local` runs them), plus the cut-over tools in §13. `npm run db:demo:rebrand` renames the demo workspaces of an existing database (below).
- **Demo names.** Every demo workspace is a fictional Aeiforo entity and no demo content names a real company: Aeiforo Group (global, with Aeiforo Materials, Aeiforo Polymers and the Northern, Eastern, Western and Harbour sites), Aeiforo China Holdings Group (`name_zh` Aeiforo（中国）控股集团, with its five 二级单位 such as Aeiforo 新材料（四川宜宾）) and the two trial examples, Aeiforo Labs and Aeiforo Ventures. No demo string mixes languages: an organisation has an English pair (`name`, `legal_name`) and a Chinese pair (`name_zh`, `legal_name_zh`), the only localized columns the schema has for tenant content; everything else a tenant types (unit and site names, people, answers, comments, file names, report text) is stored once, so the global demo is written in English and the mainland demo in Chinese. The names live in `db/seeds/demo/brand.ts`; `src/test/node/demo-brand-guard.test.ts` fails on a retired demo name or on a real company name in the seeds, the app, the tests or this file. A workspace created by sign-up or by an operator carries the name that was typed and starts empty (`server/tenancy/provision.ts`).
- **Renaming an existing database** (`db/seeds/demo/rebrand.ts`). A database seeded before the names changed, production's public demo included, is brought to them by `npm run db:demo:rebrand`. It is a dry run unless `-- --apply` is given:
  ```bash
  npm run db:demo:rebrand                                          # prints every value that would change; writes nothing (exit 3 = changes found)
  npm run db:demo:rebrand -- --apply --operator <you>@aeiforo.com  # one transaction, then a second pass that must find nothing
  ```
  It touches only the four demo organisations, by fixed id, and each only when its slug is one the demo has carried (the global one also when it is the public demo); an organisation with one of those ids and another slug is reported and left alone. Inside them it replaces the retired names in every text, JSON and text-array column (sign-in emails of the mainland demo move to `@aeiforo-cn.example`, the trial examples to `trial@aeiforo-labs.example` and `expired@aeiforo-ventures.example`) and sets the identity rows by id (organisation, entity tree, facility coordinates, the fictional stock codes). It never rewrites approval records, the audit trails, the hash chain, frozen report versions, signatures, artefacts, hashes or storage paths; retired names found there are listed as left in place. The transaction ends with a check per table that raises, and so rolls everything back, if a retired name is still in a rewritten column, and it writes one `platform_audit_log` row (`demo.rebranded`) per organisation. `db:seed:demo` runs the same rename first, so re-seeding an old local database renames its rows instead of adding a second set. Target and remote-database rule as for `db:migrate` (`MIGRATE_DATABASE_URL`, else `DATABASE_URL`). `src/test/node/demo-rebrand.integration.test.ts` proves it on a database built under the retired names, with a look-alike customer organisation that must not change.

## 5. Roles and permissions

`shared/access` (`permissions.ts`, `roles.ts`, `index.ts`) is the single vocabulary for the API and the SPA. Permissions are `resource.action`: 24 tenant permissions (`dashboard.view`, `mytasks.view`, `calculators.*`, `data.*`, `workflow.*`, `reports.*` incl. `reports.author`, `reports.signoff` and `reports.publish`, `analytics.view`, `aggregator.view`, `audit.view`, `admin.*`) and 2 platform permissions (`platform.tenants`, `platform.emission_factors`). Platform permissions can never be attached to a tenant role; they come only from a row in `platform_operators`.

| Role | 中文 | Data scope | Does |
|---|---|---|---|
| `platform_operator` | 平台运营 | platform | Nexus staff. Provisions, suspends and converts tenants, handles full-platform requests and edits the global factor library. Lands on `/console` and never sees tenant data without a support grant the tenant approved. |
| `platform_admin` | 组织管理员 | org | The tenant's administrator. Holds every tenant permission: setup, users, roles, entity tree, assignments, settings. The self-serve sign-up user gets this role. |
| `group_sustainability_officer` | 集团可持续发展负责人 | org | Reviews and approves figures and publishes reports. |
| `report_owner` | 报告主编 | org | Runs the report: assigns sections, reviews, freezes and publishes. Cannot approve data. |
| `board_signatory` | 董事会签署人 | org | Signs frozen report candidates (`reports.signoff`). Otherwise read-only. |
| `subsidiary_lead` | 二级单位负责人 | entity subtree | Reviews submissions from their part of the entity tree. |
| `plant_manager` | 基地负责人 | entity subtree | Site data, uploads, calculators. Reviews and assigns within the site. |
| `section_author`, `narrative_owner` | 章节撰稿人, 叙述性披露负责人 | entity subtree | Write the report sections they own (`reports.author`). |
| `data_contributor` | 数据填报人 | entity subtree | Answers assigned items and attaches supporting documents. |
| `auditor` | 审计师 | org | Read-only access to approved data, published reports and the trail. |
| `viewer` | 只读用户 | org | Read-only. |

- **System roles are read-only.** Every organisation gets them; a tenant may add custom roles.
- **Granting a role.** A grant succeeds only when the role belongs to the tenant, its rank is at or below the granter's, its permissions are a subset of the granter's, and the granter is not changing their own roles. The same rules apply to invitations, role edits, deactivation and API keys (a key can only carry the standard scopes its creator holds).
- **Entity scope** comes from `org_members.entity_id`, written when an invitation is accepted; entity-scoped roles must be invited at an entity. Entity-scoped roles see and review only their subtree (`server/access/scope.ts`, `server/collection/scope.ts`).
- **Session payload.** Login, MFA verify, register, sign-up verify, phone sign-in, SSO exchange and `/api/auth/me` return the same session user (`server/auth/sessionUser.ts`): `permissions[]` (the only truth), `primaryRole`, `homeRoute`, `isPlatformOperator`, `locale`, `scope` and `subscription`. An empty permission list grants nothing.
- **Routes.** `ROUTE_PERMISSIONS` in `shared/access` maps each SPA route to the permissions it needs (longest prefix wins); the sidebar, the home links and `RouteGuard` all read it.
- **Legacy slugs.** `admin` / `team-lead` / `analyst` map to `platform_admin` / `subsidiary_lead` / `plant_manager` (migration 0002).

## 6. Security model

**Sessions and sign-in**
- **Tokens.** Sessions are typed JWTs (`typ: session`, issuer `nexus`, audience `nexus:session`) that live 12 hours. `POST /api/auth/refresh` swaps a valid token for a new one that keeps the original sign-in time; 30 days after the last real sign-in it answers 401 `reauth_required`. Public demo sessions carry `demo: true`, live 2 hours and stop refreshing 12 hours after they were issued (§7.10). The client refreshes in the background before expiry. MFA challenges, SSO state and other one-off tokens are separate purpose tokens, never accepted as sessions.
- **Revocation.** Every token carries `tv`, which is checked against `users.token_version` on every request. Sign out of all devices (`DELETE /api/auth/sessions`, in Settings → Security) increments it and so revokes every session of the user, this one included. A password reset or change does the same.
- **Active users only.** Every request checks that the user is still active and still in the token's organisation, and that the tenant is not suspended (401 `tenant_suspended`). API keys of suspended organisations are refused too.
- **Login** (`api/auth/login.ts`). An unknown email, an SSO-only account (no password) and a wrong password all answer 401 `invalid_credentials`. An unknown email still runs a bcrypt comparison against a dummy hash, so timing does not reveal whether an account exists. `account_deactivated` and `tenant_suspended` are reported only after the correct password.
- **Sign-in methods.** `GET /api/auth/providers` (public) answers `{ phone }`: the login page offers mobile + SMS code only when an SMS sender really exists. The WeCom, DingTalk and Feishu sign-in buttons are gone; IM sign-in is not built (§14).
- **MFA.** TOTP secrets are encrypted at rest. Turning MFA off needs the password and a current code. In production the operator console requires TOTP (403 `operator_mfa_required`).
- **SSO (WorkOS).**
  - `initiate` signs a state JWT that carries the connection id and the SHA-256 of a random nonce. The nonce goes into the HttpOnly cookie `nexus_sso_state` (Path=/api/auth/sso, 10 minutes), and the callback accepts the state only from the browser that holds it (400 `sso_state_invalid`).
  - The WorkOS profile's connection must be the connection the state names (403 `sso_connection_mismatch`), and the user must belong to that connection's organisation.
  - The callback never puts a session in a URL. It stores the hash of a one-time code (60 s, single use) bound to the HttpOnly cookie `nexus_sso_binding` and redirects with the code; the SPA swaps it with `POST /api/auth/sso/exchange` (400 `sso_code_invalid`).
  - An admin cannot claim an SSO connection or email domain that another organisation already uses (409 `sso_connection_taken`).
- **Invitations.** Only a hash of each invitation token is stored. Invitations expire after 7 days, and resending one kills the old link. Accepting needs consent to the terms and privacy notice (PIPL personal-information consent for `cn` orgs), recorded in the audit row. `/register` only joins an existing organisation; a new organisation comes from operator provisioning or self-serve sign-up.
- **Self-serve sign-up.** Nothing is created until the emailed 6-digit code is verified. Only an HMAC of the code is stored; the pending account (with a bcrypt hash, never the password) waits in `signup_verifications`. A code lives 15 minutes, 5 wrong tries burn it, a new one can be sent every 60 s up to 5 times, and attempts are purged after 7 days. An address that already has an account gets the same 202 answer plus a "sign in instead" email, so the endpoint does not reveal who is a customer.

**Rate limits** (`server/platform/rateLimit.ts`, fixed windows counted in `rate_limit_buckets`). Authentication limits fail closed when the store is down; the rest fail open. Proxy headers are trusted only behind a configured proxy (`NEXUS_TRUSTED_PROXY`).

| What | Limit |
|---|---|
| Login | 10 / min per IP, 20 / 5 min per account |
| SMS codes | send: 10 / 10 min per IP, 5 / h per number; verify: 20 / 5 min per IP, 10 / 5 min per number; 60 s between sends, 5-minute codes, 5 wrong tries burn a code |
| Sign-up | 10 / 10 min per IP, 5 / h per email; verify: 20 / 5 min per IP and 10 / 5 min per attempt; resend: 10 / 10 min per IP |
| Password reset | forgot: 5 / 15 min per IP, 3 / h per email; reset: 10 / 15 min per IP |
| Invitation accept | lookup 30 / min, accept 10 / 10 min per IP |
| Invitations | create: 10 / h per organisation and 5 / 10 min per user; resend: 60 / h per organisation |
| User creation | 30 / h per organisation |
| Share-link password | 20 / min per IP per link and 60 / 10 min per link, fail closed |
| Public verify / public report | 60 / min per IP |
| Public demo | persona list 60 / min per IP; demo sign-in 20 / 10 min per IP, fail closed |
| SSO | initiate 5 / 10 min, callback 20 / 10 min, exchange 30 / 10 min, discover 30 / min, per IP |
| MFA | verify 10 / 5 min per user; disable 5 / 5 min |
| AI | per user and per organisation, per feature, per minute (`AI_LIMITS` in `server/ai/session.ts`: assistant 12 / 60, draft 10 / 20, explain 15 / 40, review summary 15 / 40, gap analysis 5 / 10, anomaly narrative 15 / 30, extraction 10 / 10, factor match 20 / 30), fail closed; plus the daily token budget. Demo assistant: 6 / 10 min and 30 / day per IP |
| CSV import | per organisation (10 / 5 min, 5,000 rows each) |

**Tenancy and data**
- **Mutations.** Every mutation is validated with zod and authorised from `shared/access`. The org id comes from the session, and every foreign id is checked to belong to that organisation (otherwise 404). Writes are audited (`audit_log`; operator actions also go to `platform_audit_log`). Multi-row changes run in one transaction or one data-modifying statement and re-check the state they act on.
- **Four-eyes.** Whoever prepared or submitted a figure cannot review, approve or reject it, admins included. Anyone who edited or submitted a report section cannot finalise it. Whoever froze a report candidate cannot sign it. Publishing needs at least two people across freeze, sign-off and publish.
- **Platform operators.** Nexus staff use a separate surface. An operator reads tenant configuration only through a time-limited support grant (15–240 minutes) that the tenant's admin approved; the grant never includes reported values, and both sides are audited.
- **Expired trials** are read-only: every mutation answers 402 `trial_expired` except the allow-list in `server/auth/principal.ts` (`/api/auth/*`, `/api/billing`, `/api/notifications`, `/api/user-locale`, `/api/support-access`). Reads and the GDPR export keep working. Suspension wins over the trial.
- **The public demo** is read-only for every session in it, however it was created (the demo button, a password, phone, SSO, an API key or SCIM), and for any token carrying the `demo` claim. Every mutation answers 403 `demo_read_only` except `DEMO_READ_ONLY_ALLOWLIST` in `server/auth/principal.ts`, which holds only `POST /api/auth/refresh`; signing out of this device needs no server call. So sign out of all devices, password, MFA, profile and preferences, invitations, API keys, SSO, share links, uploads, email and SMS sends, AI and the full-platform request are all refused. One opt-in exception: with `PUBLIC_DEMO_AI=on`, `POST /api/ai/assistant` (the read-only assistant) is allowed for demo sessions, under a per-IP limit and a daily token budget shared by all visitors; it is metered in `ai_usage` and writes nothing to the demo's audit trail. Every other AI endpoint stays refused. The same gate runs in the kernel, in `orgSession` (`/api/org`, `/api/reports`, `/api/workflow`), in SCIM and in the AI gate. Reads write nothing: report views skip their stale-section reconcile for demo callers (`loadBundle(..., { persist: false })`). `src/test/node/public-demo.integration.test.ts` walks every route file and proves each mutation refuses a demo session except the allow-list, and that the GET routes write no row.
- **Data residency.** The region is fixed when the organisation is created (`organisations.region`); a tenant cannot change it (`PUT /api/org-settings` → 409 `residency_fixed`). A region whose database is not configured fails closed (503 `region_unavailable`). Tenant data in session routes goes through `ctx.sql`, routed by the organisation's region; the control plane (users, organisations, roles, sessions, rate limits, the public token index, SSO codes) lives on the primary. Public tokens (verify QR codes, share links, assurance upload links) are looked up by hash in `public_token_index` and read from their organisation's region only (`server/platform/publicTokens.ts`). The remaining control-plane debts are listed in §14.
- **Files.** Evidence and published PDFs live in private Supabase Storage buckets: `evidence` (5 MB, MIME allow-list) and `report-artifacts` (PDF, 50 MB). Browsers get 60-second signed download URLs, issued only after the API's own permission checks, and upload directly to a signed upload URL. Confirming an evidence upload requires the caller to own the upload intent (`ownsUploadIntent` in `server/platform/uploadSweep.ts`); the object is read back, size- and type-checked and hashed before it is recorded, and unconfirmed uploads are deleted by the daily sweep after 24 hours. Assurance statements are checked for the PDF signature (`%PDF-`) and a 10 MB limit.
- **AI.** The browser never calls a model provider. Every AI route runs in `withAi` (`server/ai/session.ts`): the gate (organisation and deployment switches, provider configured, expired trial, public demo), per-user and per-organisation limits, the daily token budget, then one `ai_usage` row and one `audit_log` entry (`ai.<feature>`: provider, model, tokens, outcome; never prompt or answer text). Every response carries the statutory label (`ai_generated`, `ai_label`). One request has one deadline of 100 s (`server/ai/deadline.ts`), inside the 120 s function limit and shared by every model call: a run that reaches it ends normally with an `ai_timeout` error, and a stream that is cut off is still metered (reported tokens, or an estimate where the provider had reported none). The usage row and the audit entry are written before the response ends, streamed responses included. If the code is deployed before migration `0508`, the missing `ai_usage` table reads as "nothing spent yet" and logs `ai_usage_table_missing`; every other ledger failure refuses the request.
  - **Figures come from stored data.** A draft (`POST /api/ai/draft`) is grounded in the approved values of the reporting year and unit (`server/reports/sources.ts`); the model writes a token where a figure belongs and the server substitutes the stored value with its citation. Numerals the model typed itself that match no source are returned as `numerals.unverified` (`server/ai/numerals.ts`): digits and Chinese-character numerals alike, checked against typed values of the tool results, the user's own messages and confirmed dates; identifiers, links, file sizes and earlier assistant turns verify nothing. The assistant, value explanations and review summaries cite the records they used and get the same check.
  - **The assistant** (`POST /api/ai/assistant`, protocol in `shared/contracts/ai.ts`) answers as server-sent events, or as one JSON body with `Accept: application/json` for networks that buffer event streams. Its tools (`server/ai/assistant/tools.ts`) are read-only wrappers of functions the pages already use; each enforces the permission of the endpoint it mirrors and takes the organisation from the session. The model gets JSON, never SQL, and has no tool that writes; suggested next steps are deep links.
  - **Untrusted text.** Comments, file names, extracted document text and the user's own selection reach a prompt inside `<untrusted>` tags that cannot be closed from within (`server/ai/prompts.ts`); the prompts treat them as data.
  - **Accepted drafts** go into a report section through the report lifecycle's own `saveSection` (`POST /api/ai/insert-draft`): cited values become report citations pinned to their approval, and the blocks are recorded as AI-generated (`ai_draft_insertions`) so the label stays with them. A draft can be inserted only by the person who generated it.
  - **Evidence extraction** (`api/ai/extract-evidence.ts`) reads a file only after checking that the caller may read that evidence (the same scope as a download). For the mainland provider a PDF is converted first (`server/ai/pdfText.ts`): its text layer, or the embedded page images of a scan. AI-generated HTML is sanitised with DOMPurify.
  - **Languages.** A Chinese-speaking caller gets prompts written in Chinese with the product glossary; `en` and `th` use the English prompts with a language instruction.
- **Published reports.** The PDF, DOCX, iXBRL and the public link are all rendered from the frozen, hashed version, never from live data. Public links come only from `APP_BASE_URL`; a client-supplied base URL is ignored.
- **Secrets at rest.** Passwords use bcrypt. TOTP secrets, connector credentials and webhook URLs are encrypted with AES-256-GCM (`MFA_ENC_KEY`). API keys, invitation tokens, public tokens and SSO codes are stored as SHA-256 hashes; an API key is shown once.
- **Connector OAuth.** `/api/connectors/oauth/start` sets the HttpOnly cookie `nexus_oauth_state`, holding an HMAC of the one-time state (`server/connectors/oauthState.ts`). The callback accepts the state only from that browser (`invalid_state`), so a forwarded authorisation link cannot attach someone else's ERP account.
- **Errors.** One error contract (§3); no route echoes a raw exception. SCIM errors are logged and answered with a generic SCIM 500.
- **Database.** Supabase's Data API roles get nothing (0501) and RLS is on everywhere. No DDL runs on request paths, and local tooling refuses production databases.

**HTTP headers** (`vercel.json`, every path, pinned by `src/test/unit/security-headers.test.ts`): a Content-Security-Policy with `default-src 'self'`, `script-src 'self'` plus the hash of the one inline script in `index.html`, `connect-src` for Supabase, Liveblocks and Sentry only, `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'` and `upgrade-insecure-requests`; `Strict-Transport-Security` (2 years, subdomains), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment and USB off) and `Cross-Origin-Opener-Policy: same-origin`.

## 7. End-to-end flows

`e2e/onboarding-flow.spec.ts`, `e2e/collection-flow.spec.ts`, `e2e/report-lifecycle.spec.ts` and `e2e/self-serve-trial.spec.ts` drive these flows in a browser.

### 7.1 The operator provisions a tenant (`/console`)
The operator (`ops@aeiforo.com` locally) opens the provision sheet. It takes the market (`cn` or global), the names (en and zh), the legal names, the 统一社会信用代码, the data region (configured regions only, with a permanence warning), the seat limit, the licensed frameworks and the first admin. One transaction (`server/tenancy/provision.ts`, shared with self-serve sign-up) then creates:
- the organisation and its settings (a `cn` tenant starts with AI off);
- the system roles and the 集团 root entity;
- the setup state;
- a hashed first-admin invitation;
- audit rows on both sides.

The success screen shows the invitation link. The console lists tenants with setup progress, trial facts and health flags. From the console the operator can resend the admin invitation, suspend (with a reason) or reactivate a tenant, extend a trial, convert a trial to the full platform, work through full-platform requests (§7.9) and request support access.

### 7.2 The admin completes the setup checklist (`/setup`)
The admin accepts the invitation at `/register?token=` (name, password, consent) and lands on the setup checklist. Each of its seven steps is checked on the server (`server/setup/state.ts`):
1. **Profile**: legal names, consolidation method, the USCC (required for `cn` organisations; GB 32100 check digit) and A/H stock codes.
2. **Entities**: the tree, 集团 → 二级单位 → 基地.
3. **Period and frameworks**: only licensed frameworks, one period per framework, with a data cut-off date (数据截止日) no later than the deadline.
4. **Roles**: the system roles, their scope and four-eyes.
5. **Invite**: name, email, role and unit per row; a pasted list is matched by English or Chinese role name.
6. **Assign**: topics × unit × contributor (pending invitees included) × due date.
7. **Kickoff**: re-checks every gate, activates the periods, links the assignments and sends each contributor one to-do notification.

The admin's home shows the same checklist state.

### 7.3 Invitations
`/admin/users` → Invite people. Each invitation carries a role and an entity scope (required for entity-scoped roles). You can invite 1–50 people at once (all-or-nothing), within the seat limit, and only for roles you may grant. The ledger shows every invitation's status and lets you resend (a new token; the old link dies) or revoke it. Accepting creates the user, the role and the membership at the scoped entity, and links any assignments already made to that email.

### 7.4 Assign
`/admin/assignments` routes each disclosure item to an entity and an assignee. Each assignment also gets a named reviewer and approver, the owning department (归口部门) and a due date, which defaults to the period cut-off. Bulk assignment is supported. The 催办 row action reminds the assignee (once per 24 hours).

### 7.5 Collect, review, approve (one pipeline)
There is exactly one data path: `question_assignments` submit → review → approve (`shared/workflow/assignmentFsm.ts`, enforced in `server/collection/collection.ts`).
- **States**: `not_started → in_progress → submitted → reviewed → approved`, or `rejected`. Return and reject need a note, which the contributor sees. Reopening an approved item needs `workflow.approve` and a reason. The last actor can undo their own decision within 10 minutes.
- **Editing**: contributors work in `/my-tasks`, `/data/entry/:questionId`, `/data/spreadsheet` or the disclosure editor, with manual or calculator entry. Every edit sends the version it was based on; a stale edit gets 409 `edit_conflict` with the colleague's value. Supporting documents attach to the assignment (direct upload to storage, §6).
- **Routing**: a named reviewer or approver cannot be skipped. Otherwise the in-scope holders of `workflow.review` / `workflow.approve` decide. The queues at `/workflow/review` and `/workflow/approval` show only the items the caller may decide.
- **Approved values**: every approval writes an immutable row in `assignment_approvals` with a content hash (`sha256:`, the same in SQL, `server/collection/approvedValues.ts` and `src/lib/approvalHash.ts`, with the canonical form in `shared/workflow/approvalCanonical.ts`). Reopening an item supersedes its current approval, and the next approval writes a new row. The fields of an approved item are frozen. Reports cite these approvals (`GET /api/workflow?view=approved-values|approval`).
- **Reminders and escalation** (`server/collection/escalation.ts`): run daily by the Vercel cron `/api/cron/escalate` (`0 1 * * *`) or `npm run jobs:escalate`. Each day's run happens once; a recipient gets at most one reminder per item per 24 hours; locked, published or archived periods are skipped. The same cron deletes abandoned direct uploads.

  | When | Sent | To |
  |---|---|---|
  | 7 days and 1 day before the due date | due soon | the assignee |
  | Every day after the due date | overdue | the assignee |
  | ≥ 3 days overdue | escalation | the named reviewer (or the in-scope reviewers) |
  | ≥ 7 days overdue | escalation | the report owners |
  | Waiting ≥ 3 days for a decision | review / approval pending | the reviewer / approver |

### 7.6 Reports: from approved data to a signed, published report
A report belongs to one reporting period (`/reports`, `api/reports/index.ts`; rules in `shared/reports/lifecycle.ts` and `server/reports/lifecycle.ts`). Mainland organisations get the exchange sustainability-guideline outline; everyone else gets a GRI-referenced one. Mandatory chapters cannot be left out. The title follows the period: 《2026 年度可持续发展报告》, or 《2026 年度环境、社会及管治报告》 for an HKEX period.

1. **Write.** The report owner (主编) gives each section an author, a reviewer (not the author) and a due date. The author edits in `/reports/:reportId`; opening a section takes a 10-minute edit lease, and presence shows who is where. Every save carries the revision it was based on. Figures are inserted from the Data panel as chips that cite an approved value of this organisation in the same reporting year (`server/reports/sources.ts`); the text never stores the number itself.
2. **Live data.** Every read re-checks each citation against the source's current approval. When a source is reopened or re-approved, the citation goes stale and a finalised section drops back to 待审阅. The author updates it to the new value (更新为新数值), and the section is reviewed again.
3. **Review.** Statuses are 未开始 → 撰写中 → 待审阅 → 已退回 / 已定稿. A section cannot be submitted while a citation is unapproved or stale. Anyone who edited or submitted a section cannot finalise it.
4. **Read-through and freeze.** The owner starts the read-through; the owner and every section owner confirm they have read the current text, and each receipt is bound to a reading hash. The owner then freezes the report into a candidate `v1.0-rcN`, whose content hash is the SHA-256 of its canonical JSON (`shared/reports/canonical.ts`).
5. **Sign-off, board resolution, lock.** Each designated board signatory signs that exact hash; the person who froze the candidate cannot sign. The board resolution date must be valid, not in the future and not before the freeze, in the organisation's civil time zone (Asia/Shanghai for CN). Withdrawing or rejecting the candidate voids its signatures. Locking turns the candidate into `v1.0`.
6. **Publish.** Only a locked version can be published, never before the board resolution date, and only with at least two people across freeze, sign-off and publish. The PDF is rendered once from the frozen version, stored (in Supabase Storage in production), hashed and anchored with OpenTimestamps. HKEX zh reports also get a 繁體中文（香港） edition. Word, iXBRL and the public link (`/public/report/:token`, optionally password-protected) come from the same frozen copy.
7. **Verify.** `/verify/:token` recomputes the PDF hash and the content hash, and checks every signature and the board resolution; the reader's browser also recomputes the content hash. Any tampering shows 核验未通过 / verification failed.

Each report action is checked like every other mutation (§6) and runs in one transaction that starts with `nexus_guard(...)`. Milestones (frozen, signed, withdrawn, locked, published) are added to the hash chain.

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
Requesting assurance creates a one-shot auditor upload link (`/assure/:token`, no login; per-IP and per-token rate limits). The auditor uploads the signed statement (PDF, up to 10 MB; directly to storage when it is configured). Auditors read `/reports/auditor`: approved values, per-entity lineage and an in-browser hash check. There is no assurance review workspace (PBC lists, sampling, findings) yet.

### 7.9 Self-serve free trial
Anyone can create an organisation for their company and use the full platform free for 90 days. Clients only ever see "Free trial — N days left" (免费试用剩余 N 天) and one action, "Request full platform" (申请开通正式版). No prices or plan tiers appear anywhere in the product; the plan is an internal field shown only in the operator console.

1. **Sign up** (`/signup`, linked from `/login`): name, work email, company, password, market (global or 中国大陆), language and consent (with the PIPL notice for 中国大陆). `POST /api/auth/signup` emails a 6-digit code. In local development and CI with no email provider the code is `000000`; a deployment with no provider (previews included) refuses sign-up with 503 `email_not_configured`.
2. **Verify** (`/signup/verify`): `POST /api/auth/signup?action=verify` creates, in one transaction, the organisation exactly as operator provisioning does (§7.1), on a 90-day trial with 10 seats and every framework, with the user as `platform_admin`, and returns a session. The user lands on the setup checklist (`/setup`, §7.2). An address that already has an account can never verify (409 `email_taken`), and the verify screen always offers "sign in instead".
3. **Trial.** The shell shows the trial banner with the days left (`src/features/subscription/TrialBanner.tsx`), and Settings → Workspace access (`/settings/workspace-access`) shows the trial status. The organisation's admins are reminded 14, 7 and 1 days before the end and when it ends (an email in each admin's language plus an in-app notification), by the daily cron `/api/cron/trial` (`0 2 * * *`) or `npm run jobs:trial`. Only the most urgent due notice is sent, and only once (`trial_notices`).
4. **Request the full platform** (admin, `POST /api/billing`): an optional seat estimate, message and contact phone. The request is saved (one open request per organisation, 409 `request_open`), Aeiforo sales are emailed at `SALES_NOTIFY_EMAIL`, and the requester gets a confirmation. This works even while the organisation is read-only.
5. **Convert** (operator, `/console` → requests): mark a request contacted, declined or converted. Converting sets the internal plan and the seat limit, clears the trial end (read-only lifts at once), closes the request, audits both sides and emails the client that the full platform is active. The operator can also convert a trial organisation directly (`convert-to-full`) or extend a trial by 1–180 days (`extend-trial`; the reminders re-arm).
6. **Expiry.** When the trial ends without conversion, the organisation becomes read-only (§6). Every change answers 402 `trial_expired`; the banner and a read-only notice explain why and point to "Request full platform"; reads, sign-in, the request itself, notifications, language and support access keep working.

### 7.10 Public demo
One organisation, Aeiforo Group, is open to everyone to look around, read-only. Anyone who wants to work with their own data starts a free trial (§7.9) and gets their own organisation.

1. **Pick a persona** (`/login` → "Explore the demo workspace"). `GET /api/auth/demo` answers `{ enabled, personas: [{ id, name, role, roleLabel }] }`: the demo organisation's active users that have a role, never Nexus staff, most senior role first, labelled in the request language. No email or password is sent to the browser. Locally the nine personas are Aeiforo Group accounts in §1.
2. **Sign in.** `POST /api/auth/demo { userId }` returns a session for that persona (`{ token, expiresAt, user }`, the same session user as a login, with `publicDemo: true`). The token carries `demo: true` and lives 2 hours; refresh keeps it alive for at most 12. A user outside the demo organisation, an inactive user or an operator answers 404 `demo_persona_not_found`; with `PUBLIC_DEMO=off`, 404 `demo_unavailable`. Issuing a session writes nothing to the shared organisation (no last-login, no audit row); the server log records the persona's user id only. Contract: `shared/contracts/auth.ts`.
3. **Explore.** The persona lands on their home (§7.7) and can open every page their role allows. The shell shows "Demo workspace — read-only. Start your free 90-day trial" instead of the trial banner, and the button goes to `/signup`. Settings hides sign out of all devices; changing the language changes the screen only.
4. **Try to change something.** The server answers 403 `demo_read_only` (§6), and the app opens a dialog: "Start free trial" (`/signup`) or "Keep exploring".
5. **Start a trial.** Opening `/signup` from a demo session signs the demo session out first, then the self-serve sign-up runs as in §7.9.

The demo organisation never expires and never gets trial notices: 0506 clears its trial end and forbids setting one, the trial-notice cron skips it, and it cannot request the full platform. `e2e/public-demo.spec.ts` drives the visitor's path in a browser.

## 8. Modules

### 8.1 Disclosure editor and realtime
- **Editor**: three panes, `src/features/disclosure/DisclosureEditor.tsx` + `src/features/disclosure/editor/`. Open it from the Disclosure library (`/reports/library`). Decisions follow the server's `can_review` / `can_approve`, and returning an item needs a note.
- **Presence**: client `src/lib/liveblocks.ts`, auth `api/liveblocks-auth.ts` (`server/collab/liveblocks.ts`). Rooms are org-scoped (`nexus:<orgId>:framework:<id>`, `nexus:<orgId>:report:<id>`), and a token grants `nexus:<orgId>:*` only.

### 8.2 Spreadsheet formulas
- **Engine**: HyperFormula, loaded on demand (`src/lib/formulaEngine.ts`, helpers in `src/lib/formulas.ts`, UI in `src/features/data-entry/spreadsheet/FormulaBar.tsx`) on one `Disclosures` sheet: SUM, AVERAGE, COUNT(A/IF/IFS), SUMIF(S), MIN/MAX, ROUND, ABS, IF/AND/OR/NOT, VLOOKUP, INDEX/MATCH, and text and date functions.
- **Saving**: `TODAY()` is stamped as a literal date on save. The formula and the computed value are stored together, and reports cite values only.
- **Licence**: HyperFormula runs with the `gpl-v3` key. Get a legal review before commercial distribution.

### 8.3 Calculators and PCAF
- **Scope 1/2/3**: calculators in `src/calculators/` (Scope 3 cat01–cat15), UI in `src/features/calculators/`. The arithmetic and factor tables are shared with the server (`shared/calc/scope3.ts`). `api/calculators/compute.ts` computes Categories 1, 6 and 7 on the server and answers 501 `calculator_not_server_computable` for the rest; without a library factor it answers 422 rather than using a placeholder. Spend inputs are in USD with no FX conversion, and spend-based factors are illustrative sector averages, labelled as such.
- **PCAF**: 9 asset classes with DQ scores 1–5 (`api/pcaf/*`, math in `shared/calc/pcaf.ts`). **The fallback factor tables are illustrative averages; do not use them for client disclosures.** Results that rely on them carry DQ 4–5 and a warning.

### 8.4 Connectors
- **Connectable adapters** (`server/connectors/providers/`, registry `server/connectors/registry.ts`): OAuth for SAP S/4HANA Cloud, Oracle Fusion, Workday, Salesforce, Google Cloud Billing and Azure / M365. The Connectors page shows a "Connect" card only when that provider's OAuth configuration is complete on the server (§2). There is no "coming soon" catalogue.
- **API-key and key-pair adapters** (NetSuite, Snowflake, AWS Cost Explorer, Generic REST) exist in the registry but cannot be set up from the app; their data comes in through CSV import.
- **CSV import**: `POST /api/connectors/import` maps rows through a connector template into `activity_data` (as drafts), 5,000 rows per import. The browser decodes UTF-8, UTF-16 and GB18030 (`src/lib/csv.ts`).
- **Storage**: credentials are encrypted at rest; rows are upserted idempotently into `activity_data`; sync failures are recorded on `connector_sync_runs`.

### 8.5 Report outputs: PDF, DOCX, iXBRL
- **Rendering**: `server/reports/pdf.tsx` (@react-pdf) and `server/reports/docx.ts` render the frozen renderer input (`server/reports/render.ts`); the dictionary is `server/reports/i18n.ts`. Noto Sans SC is bundled in `api/_fonts` (OFL) and included only with `api/reports/index.ts` by `vercel.json`.
- **iXBRL**: the engine is `server/reports/ixbrl.ts` and the taxonomy `server/reports/ixbrlTaxonomy.ts`: 257 concepts covering ESRS, ISSB, SEC, GRI and the EU Taxonomy, and none for CN/HKEX/CASS. Facts come from the frozen citations (`api/reports/[id]/ixbrl.ts`). Validation is structural only. **Do not file the output with ESMA/OAMs as is**: a certified filing needs a partner (CoreFiling, ParsePort, IRIS Carbon, Workiva).

### 8.6 Audit chain
- **Hash chain**: `server/ledger/hashChain.ts` keeps a per-org `blockchain_records` chain, where `hash = sha256(prev + type + payload + ts)`. The event log is `audit_log` (`server/platform/audit.ts`).
- **UI**: `/admin/audit` and `/admin/audit-chain` verify the chain, anchor its tip through OpenTimestamps and download `.ots` receipts.

### 8.7 GDPR export, API keys, SCIM, health
- **Export**: `GET /api/admin/export` (`admin.org`, Settings → Security) streams a zip of the organisation's data, up to 100,000 rows per table, excluding password, MFA, SCIM and API-key hashes. It works on a read-only trial. There is no account-deletion endpoint yet.
- **API keys**: `Authorization: Bearer aei_<key>`, managed at `/admin/api-keys`. Keys carry standard scopes only (`data.view`, `data.upload`, `data.approve`, `reports.view`, `reports.create`, `analytics.view`, `workflow.view`), and only scopes the creator holds. Keys cannot refresh sessions or sign out devices.
- **SCIM 2.0**: `api/scim/v2/*`, with tokens at `/admin/scim`.
- **Health**: `GET /api/health` (public; booleans and provider names only) returns `ok`, the commit, the serverless region, the database status with `schemaVersion` (the latest applied migration), the integrations (email provider, SSO, AI: configured when either model provider has credentials, with each provider, the `AI_ENABLED` switch and the demo-assistant flag reported separately; realtime, Sentry, EU/APAC/CN regions, SMS, storage provider) and `dataRegions` (primary and configured). A degraded deployment answers 503 with the same body. Admins see the same at `/admin/system-status`.

## 9. China edition

**Shipped**
- **Market `cn`**: set at provisioning or sign-up and in Settings → Market (the Aeiforo China demo uses it). It gives a zh default locale, the Asia/Shanghai calendar, CNY, the mainland AI provider (`LLM_CN_*`) and the regulatory calendar for SSE/SZSE/BSE/HKEX. New `cn` tenants start with AI off.
- **Terminology**: a full zh UI, held to the terminology and typography gate `src/i18n/zhTerminology.ts`. The gate bans terms such as 工作区, 财年/FY, 业务单元, 框架包, 驻留 and 「」, and requires full-width punctuation plus a half-width space between Chinese and Latin text or digits (`src/i18n/zhSpacing.ts`). `src/test/unit/zh-terminology.test.ts` scans every zh string the product ships. Product terms: 组织 (never 工作区), 免费试用, 正式版.
- **Onboarding**: 统一社会信用代码 validation (GB 32100 check digit), A/H stock codes, consolidation method (运营控制权法 …), the entity levels 集团 → 二级单位 → 基地, 归口部门 on assignments, and 催办 reminders.
- **Reports**: the SSE guideline outline; titles 《YYYY 年度可持续发展报告》 / 《YYYY 年度环境、社会及管治报告》; board dates in Beijing time; Chinese PDF/DOCX/iXBRL with CSAE 3101 assurance wording; a 繁體中文（香港） edition for HKEX (`shared/zhHant.ts`, OpenCC cn→hk plus HKEX terms such as 持份者, 管治 and 鑒證).
- **`cn` region**: `shared/regions.ts`, labelled 中国大陆（阿里云华东 2 上海）. A `cn` org fails closed without `DATABASE_URL_CN`. Without the Supabase variables, files stay in the regional database.
- **Filing footer**: `src/components/CnFilingFooter.tsx` shows the ICP / 公安备案 footer from `VITE_CN_ICP` / `VITE_CN_PSB` on the login and public pages; a global org's public pages hide it.
- **Phone sign-in**: phone + SMS code for +86 / +852 / +853 (`api/auth/otp.ts`, `shared/phone.ts`), with the same MFA gate as password login, offered only when an SMS sender exists.
- **Privacy**: PIPL personal-information consent on accepting an invitation and on a 中国大陆 sign-up.
- **Data**: MEE 2023 grid factors (preferred for CN orgs), the Green Ledger (绿证 / CCER / EACs), CSV with BOM export and GB18030 import, and per-org DingTalk/Feishu/WeCom notification webhooks.

**Regulatory context** (as of 2026-10)
- **SSE/SZSE/BSE guidelines** (12 Apr 2024, effective 1 May 2024): mandatory for SSE 180, STAR 50, SZSE 100, ChiNext and dual-listed issuers. The first report is FY2025, due 30 Apr 2026 and board-approved. They cover 21 topics, with Scope 1+2 mandatory.
- **MOF CSDS**: the Basic Standard 财会〔2024〕17号 and Climate No.1 财会〔2025〕34号. Voluntary for now.
- **HKEX Appendix C2 Part D** (IFRS S2-based): from FY2025, with LargeCap Scope 3 from FY2026.
- **CASS-ESG 5.0**: indicators need native review. Assurance in China usually cites CSAE 3101.

**Still open in code**
- **Deployment**: a mainland deployment must be its own stack with its own primary database (see the region debts in §14).
- **SMS**: no adapter ships (`server/notify/sms.ts`), so production phone sign-in is off and hidden. IM (WeCom/DingTalk/Feishu) sign-in is not built; invitations go by email or copied link only.
- **Offshore services**: Liveblocks, OpenTimestamps, Microsoft 365 / Resend, WorkOS, Supabase and Vercel have no mainland alternatives wired in yet; Yjs, an RFC 3161 TSA / BSN and DirectMail are candidates.
- **Not scanned by the zh gate**: the iXBRL taxonomy labels (`server/reports/ixbrlTaxonomy.ts`, which must match the taxonomy) and the demo seeds.
- **Other gaps**: spend-based Scope 3 / PCAF are in USD (no GB/T 2589 tce conversion); there is no e-seal; A+H dual mapping and the SSE 21-topic double-materiality mapping are not verified.

**Not code: legal and infrastructure** (the critical path)
1. A Chinese legal entity or licensed partner.
2. ICP 备案 + ICP operating licence.
3. Mainland hosting (Alibaba or Tencent Cloud); Vercel and Supabase cannot serve the mainland.
4. MLPS 2.0 Level 3, plus PIPL/DSL compliance with data kept onshore.
5. GenAI: CAC-filed models only, with labelling. Ship CN with AI off until a model is filed.
6. Blockchain-service filing, or no Bitcoin anchoring for CN orgs.
7. An e-seal provider, 数电票 invoicing and assurance partners.
8. An annual native expert review of the CN question sets.

## 10. Internationalisation

- **Setup**: `src/i18n/index.ts` (i18next) loads one lazy chunk per language (`src/i18n/bundles/en.ts`, `src/i18n/bundles/zh.ts`): the root `en.json` / `zh.json` plus every `locales/<lang>/<area>.json`, available as `t('<area>.key')`. A session downloads only the language it shows, and zh has no runtime fallback to en. en is canonical; zh-CN / zh-Hans resolve to `zh`.
- **Persistence**: the choice is stored in `localStorage` (`aeiforo_lng`) and on the server (`users.locale`). It sets `<html lang>`, which drives the CJK CSS.
- **Adding a key**: add it to en and zh in the same change; `src/test/unit/i18n-parity.test.ts` fails otherwise. Use i18next plurals (`_one` / `_other`) for counts in en; zh has no `_one`. Use interpolation, never concatenation.
  - zh strings must pass `src/i18n/zhTerminology.ts` (§9). A justified exception goes in `src/test/unit/zh-terminology.allowlist.ts`, with a reason.
  - Format numbers and dates with `src/lib/fmt.ts` (万/亿 in zh). Use `src/lib/itemLabel.ts` for questionnaire text (`line_item_zh`).
- **Server strings**: `server/i18n/messages.ts` (notifications, emails, IM bots, AI labels), `server/i18n/errors/` (every error code in en and zh; `src/test/node/server-route-contract.test.ts` checks that every literal code has a message) and `server/reports/i18n.ts` (reports). The request locale is the user's locale, then `Accept-Language`, then the organisation's market.

## 11. Testing and UAT

**Scripts**

| Command | What it runs |
|---|---|
| `npm test` | Vitest, both projects: `web` (jsdom + msw: `src/test/unit`, `src/test/component`) and `node` (`src/test/node`). The Postgres suites run only when `NEXUS_TEST_PG_URL` is set. |
| `npm run test:unit` | The same without `*.integration.test.ts` (what CI's `unit` gate runs). |
| `npm run test:pg` | Only the Postgres suites (`--project node integration`); refuses to start without `NEXUS_TEST_PG_URL`. |
| `npm run test:coverage` / `test:watch` | Coverage report / watch mode. |
| `npm run lint` | ESLint over the repository, judged against `eslint-baseline.json` (`scripts/lint-ratchet.ts`): no rule may exceed its recorded count (607 problems in total today), and a rule with no baseline is an error. `-- --report` prints the per-rule table; `npm run lint:baseline` lowers the baseline (it never raises one without `-- --allow-increase`). |
| `npm run format:check` | Prettier check (a CI gate). |
| `npm run knip` / `knip:production` | Dead files, exports and dependencies (informational in CI; the dependency subset is a gate). |
| `npm run bundle:budget` | After `npm run build`: the initial JS (the entry chunk plus everything it preloads) must stay within the budget in `scripts/bundle-budget.ts`. |
| `npm run e2e` | Playwright against `E2E_BASE_URL` (default `http://localhost:5173`). |
| `npm run e2e:stack` | Full local reset (`scripts/db-reset-local.ts`), then Playwright with `E2E_STACK=1`, which starts the local API and `vite preview` of `dist/` itself; one worker. Needs a prior `npm run build`. |
| `npm run uat:stack` | The user-acceptance run (below). |

**Postgres suites.** Each `src/test/node/*.integration.test.ts` creates a throwaway database `nexus_it_<suite>_<random>` next to `NEXUS_TEST_PG_URL`, migrates and seeds it, and drops it afterwards; the demo seed is not needed. Suites that seed the demo organisation themselves call `demoAsOrdinaryTenant` (`src/test/node/pgHarness.ts`) so it stays writable for them; `createTestDb(prefix, { publicDemo: true })` keeps it the public demo. Locally the suites skip without the variable; on CI (`CI=true`) they fail instead.

```bash
NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
```

The suites: `admin-export`, `api-security` (auth, tenancy, grants, four-eyes, frozen copies), `assurance-submit`, `auth-sessions` (refresh, revocation), `collection-workflow` (scope, conflicts, routing, approvals and hashes, escalation), `e4-home-otp` (persona homes, phone sign-in), `evidence-storage`, `public-demo` (the demo endpoint, the read-only route walk, GET routes write nothing), `primary-region`, `report-lifecycle`, `seed-and-dates`, `self-serve-trial`, `server-security`, `supabase-platform` (RLS gate, privileges), `tenancy-onboarding` (provisioning, invitations, setup, support access, suspension), `tenant-convert-to-full` and `upload-sweep`.

**Gate tests** (part of `npm test` and `test:unit`)
- `src/test/unit/routes.test.tsx`: one URL per page, no redirect chains, every nav link routed, the route guard;
- `src/test/unit/i18n-parity.test.ts`, `src/test/unit/zh-terminology.test.ts` and `src/test/unit/server-i18n.test.ts`;
- `src/test/unit/shared-access.test.ts` (every permission used in code exists) and `src/test/node/permission-catalogue.test.ts` (every registry entry and route endpoint names catalogue permissions);
- `src/test/node/server-route-contract.test.ts` (every route goes through the kernel; no raw error text; every error code translated);
- `src/test/node/registry-contract.org.test.ts` and `src/test/node/registry-contract.lifecycle.test.ts` (every view and action has a permission and a schema; the reviewed public lists);
- `src/test/node/auth-hardening.test.ts` (purpose vs session tokens, 12-hour sessions, no DDL outside migrations, demo guards, proxy headers);
- `src/test/node/trial-readonly.test.ts`, `src/test/node/auth-providers.test.ts` and `src/test/node/connector-oauth-binding.test.ts`;
- `src/test/node/vite-env.test.ts` (`.env` is never read locally; the production build guard for the retired `VITE_DEMO_PASSWORD`);
- `src/test/unit/security-headers.test.ts` (`vercel.json`: region, headers, CSP script hashes, font include);
- `src/test/unit/assignment-fsm.test.ts`, `src/test/unit/report-lifecycle.test.ts` and `src/test/unit/cutover-tools.test.ts`.

**End-to-end** (`e2e/`, Chromium)
- `auth`, `health`, `accessibility` (axe, WCAG 2.1 AA critical/serious, with reduced motion), `visual`, `happy-path`;
- `navigation`: every sidebar and admin route in en and zh, plus every legacy URL;
- `homes`: every demo persona of both demo orgs, in en and zh; Aeiforo China users sign in by phone;
- `route-guard`: a contributor gets the 403 page on an admin URL, and the admin does not;
- `onboarding-flow`, `collection-flow`, `report-lifecycle` (zh, Aeiforo China) and `self-serve-trial`;
- `public-demo`: a visitor explores as a contributor, is refused a save and starts a trial.

Running them:
- **Against a running stack** (`npm run db:reset:local && npm run dev:all`): `E2E_BASE_URL=http://localhost:5173 E2E_DEMO_PASSWORD=demo2026 npx playwright test --workers=1`. Use one worker, because sign-in is rate-limited per IP. Without `E2E_DEMO_PASSWORD` the live specs skip. `E2E_LOCAL=1` lets Playwright start Vite itself (UI-only specs). `PW_CHANNEL=chrome` uses the installed Google Chrome.
- **Self-contained** (what CI does): `npm run build && npm run e2e:stack`. It needs `DATABASE_URL` pointing at a local database (which it resets), and uses `API_PORT` (default 3000) for the API and `E2E_PORT` (default 4173) for `vite preview`. `report-lifecycle` and `self-serve-trial` change seeded data, so they need the fresh reset that `e2e:stack` performs; against a long-running stack run `npm run db:reset:local` first.

**User acceptance (UAT)**

```bash
npm run build && npm run uat:stack
```

`uat:stack` resets the local database and runs Playwright with `UAT=1` against the production build (`E2E_STACK=1`, one worker). `playwright.config.ts` then defines two projects:
1. `uat-personas` runs `e2e/uat/personas.spec.ts`: 13 personas — operator, org admin, group sustainability officer, report owner, board signatory, subsidiary lead, plant manager, section author, data contributor, auditor, Aeiforo China contributor signing in by phone (zh), trial admin and expired-trial admin. Each signs in, sees their home in en and then in zh (with no banned zh terms), opens the page of their core job, is refused a forbidden route (the 403 page; the operator bounced to `/console`; a tenant admin gets the 404 page for `/console`, which does not exist in the tenant app) and signs out. No API call may answer 401/403 on the way and no page may throw. The trial admin sees "12 days left" and no pricing; the expired-trial admin's write gets 402 `trial_expired`. Aeiforo Group personas sign in with a password and are read-only there (§7.10), so their journeys only read. Three more journeys: a new self-serve sign-up in zh (sign up → code → setup checklist with the trial banner); a public-demo visitor who opens the contributor persona from the demo button, works a Scope 1 figure with the calculator, has the save refused with the read-only dialog (nothing saved) and goes on to sign-up; and sign out of all devices in the Aeiforo Labs trial organisation, which ends a second session and opens sign-in with its explanation. A contributor's real submission with evidence runs in `collection-flow` (Aeiforo China).
2. `uat-flows` (after the personas) runs the business flows: `onboarding-flow`, `collection-flow`, `report-lifecycle`, `self-serve-trial` and `route-guard`.

Every step is screenshotted. Results are written as JSON to `UAT_REPORT` (default `test-results/uat.json`) and the persona screenshots to `UAT_SHOTS` (default `test-results/uat-shots`), for the sign-off record.

## 12. CI and deploy

**CI** (`.github/workflows/ci.yml`) runs seven gates in parallel on every pull request and every push to `main` (npm and Playwright browsers cached):

| Gate | Runs |
|---|---|
| `typecheck` | `npm run typecheck` (web + api/server/scripts/db/shared) |
| `lint` | `npm run lint` (the ratchet); the knip dependency gate (`npx knip --include unlisted,unresolved,binaries`); `npm run format:check` (Prettier, a hard gate); the full `npx knip --production` report (informational, `continue-on-error`) |
| `unit` | `npm run test:unit` (JUnit report uploaded) |
| `integration` | Postgres 15 service: `npm run test:pg`, then a check that no suite was skipped; then migrations and the reference seed on an empty database twice (the second run must be a no-op), and `db:migrate:status` |
| `build` | `npm run build` + `npm run bundle:budget`; uploads `dist/` |
| `e2e` | Postgres 15: `npm run db:reset:local`, then `npx playwright test --workers=1` against the built `dist/` (`E2E_STACK=1`: local API + `vite preview`); report and traces uploaded on failure |
| `audit` | `npm audit --audit-level=high` |

The UAT projects are not part of CI; run them before every release (§11).

**`migrate`** runs on pushes to `main` only, after all seven gates, in the `production` environment, with `NODE_ENV=production`. It requires the `MIGRATE_DATABASE_URL` secret and refuses a transaction-pooler URL (port 6543), then runs `db:migrate:status` → `db:migrate` → `db:seed:reference`. The optional `DATABASE_CA_CERT` secret makes TLS verify the server. An opt-in deploy step follows when the repository variable `NEXUS_DEPLOY_FROM_CI` is `true` (secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, with Vercel's automatic production deploys for `main` turned off).

**Hosting** (`vercel.json`)
- **Vercel** serves the SPA and the 93 `api/` functions. Functions run in `sin1` (Singapore), next to the Supabase project in `ap-southeast-1`. `maxDuration`: 60 s for `api/org.ts` and iXBRL; 120 s for AI (the assistant streams), reports, connectors and the export; 30 s for workflow; 300 s for the crons. The CJK fonts ship only with `api/reports/index.ts`.
- **Rewrites and redirects**: `/api/*` goes to the functions and everything else to the SPA; the old marketing-site paths redirect (301) to `/login`.
- **Headers**: the security headers in §6, on every path.
- **Crons**: `/api/cron/escalate` daily at 01:00 UTC (reminders, escalation, upload sweep) and `/api/cron/trial` daily at 02:00 UTC (trial notices, sign-up housekeeping); both need `CRON_SECRET`.
- **Deploys**: Vercel deploys `main` to production automatically, so **merging to `main` is a production deploy**. The `migrate` job runs after the CI gates, which can be after Vercel has promoted the new code. So every migration must work with the previous release (§4), and a release whose code needs new schema has its migrations applied before the merge (as in §13) or uses the opt-in CI deploy.
- **Health**: use `GET /api/health` for uptime checks.
- **Rollback**: Vercel instant rollback reverts code only; migrations are forward-only (§4).
- **Troubleshooting**: pages return 500 → check `JWT_SECRET` / `DATABASE_URL`; 503 `config_missing` → `APP_BASE_URL` (https) or `MFA_ENC_KEY`; login hangs → `ALLOWED_ORIGINS`; 503 `region_unavailable` → `PRIMARY_DATA_REGION` and the organisations' region labels; uploads fail → `SUPABASE_*` and the CSP `connect-src`; the editors run solo → `LIVEBLOCKS_SECRET_KEY`; the crons answer 503 → `CRON_SECRET`.

**Dependency policy.** `npm audit --audit-level=high` is a gate (0 known vulnerabilities at this release). Node is pinned to `>=22.12 <23`. `overrides` in `package.json` pin patched transitive versions: `@vercel/node` → `undici`, `path-to-regexp` and (via `@vercel/static-config`) `ajv`; `@mapbox/node-pre-gyp` → `tar`; `archiver` → `readdir-glob`; `exceljs` → `unzipper`, `uuid` (exceljs only reads spreadsheet evidence as text, in `server/ai/spreadsheetText.ts`, pinned by `src/test/node/spreadsheet-text.test.ts`). Lower the bundle budget whenever the initial download shrinks.

## 13. Production cut-over checklist

This moves production from the current Neon database and `main` to this release on Supabase in Singapore (`ap-southeast-1`). Do it once, in order, in an announced maintenance window. Run every command from a fresh clone of the release commit (it has no `.env`), with the URLs exported in that shell only. Placeholders: `<NEON_URL>` (Neon direct, non-pooled), `<SUPA_SESSION_URL>` (Supabase session pooler or direct host, port 5432, `sslmode=verify-full`), `<SUPA_POOLER_URL>` (the transaction pooler, port 6543), `<CA_PEM>` (the CA certificate file).

**A. Prepare Supabase (before the window)**
1. Create the project in the region **Southeast Asia (Singapore), `ap-southeast-1`**.
2. Database settings → SSL: **Enforce SSL** on incoming connections. Download the CA certificate; its PEM is `DATABASE_CA_CERT`.
3. **Turn the Data API off** (or expose no schemas). Nexus never uses it, and 0501 also strips the API roles.
4. Turn on **PITR** and confirm daily backups. Optionally add network restrictions. Size the pooler above Vercel instances × `NEXUS_PG_POOL_MAX`.
5. Create the storage buckets (plan first, then apply):
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service key> npm run storage:setup
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service key> npm run storage:setup -- --yes
   ```
   It creates or updates the private `evidence` and `report-artifacts` buckets with their size limits and MIME allow-lists; it never deletes anything.
6. **Vercel, Production environment** (takes effect with the next deploy):
   - `DATABASE_URL=<SUPA_POOLER_URL>` with `sslmode=verify-full`, `DATABASE_CA_CERT`, `PRIMARY_DATA_REGION=apac`, and optionally `NEXUS_PG_POOL_MAX`;
   - `JWT_SECRET`; `MFA_ENC_KEY` (if production never had one, set it to the current `JWT_SECRET` value so that existing TOTP secrets still decrypt); optionally `OTP_HMAC_KEY`;
   - `ALLOWED_ORIGINS`, `APP_BASE_URL` (https), `CRON_SECRET`;
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`;
   - `MS_GRAPH_TENANT_ID`, `MS_GRAPH_CLIENT_ID`, `MS_GRAPH_CLIENT_SECRET`, `EMAIL_FROM`, `SALES_NOTIFY_EMAIL` (or, where the tenant allows SMTP AUTH, `SMTP_HOST=smtp.office365.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER`, `SMTP_PASS`); leave `SIGNUP_REGION` unset (it follows `apac`);
   - as used: `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `LIVEBLOCKS_SECRET_KEY`, `ANTHROPIC_API_KEY`, `VITE_SENTRY_DSN` and the connector variables (§2);
   - **remove** `VITE_DEMO_PASSWORD` (the build fails with it), and never set `NEXUS_ALLOW_REMOTE_DB`, `DEMO_PASSWORD`, `CN_DEMO_PASSWORD` or `SMS_PROVIDER`. Do not set `DATABASE_URL_APAC` (apac is the primary) or other regions' URLs.
7. **GitHub**, `production` environment: the secret `MIGRATE_DATABASE_URL=<SUPA_SESSION_URL>` (the `migrate` job fails without it) and, optionally, `DATABASE_CA_CERT`.
8. **Microsoft 365**: in Entra, register an app (single tenant), add the Microsoft Graph **application** permission `Mail.Send` and grant admin consent, and create a client secret (note its expiry). Limit the app to the sending mailbox with an Exchange application access policy (`New-ApplicationAccessPolicy -AppId <client id> -PolicyScopeGroupId <mailbox> -AccessRight RestrictAccess`). Publish SPF and DKIM for the sending domain. SMTP AUTH is the fallback only where Security Defaults are off (`Set-CASMailbox <mailbox> -SmtpClientAuthenticationDisabled $false`).

**B. Copy the data (in the window)**
1. Stop writes to Neon for the window (for example `ALTER DATABASE <db> SET default_transaction_read_only = on;`, then restart the compute) so that the copy and the counts are exact. Keep Neon read-only, not deleted, until sign-off.
2. Dump the `public` schema and restore it with `pg_dump` / `pg_restore` 17 (at least the newer server's major version):
   ```bash
   pg_dump "<NEON_URL>" -Fc --no-owner --no-privileges --no-subscriptions --no-publications --schema=public -f nexus.dump
   pg_restore -l nexus.dump | grep -vE ' SCHEMA - public | COMMENT - SCHEMA public ' > nexus.list
   PGSSLROOTCERT=<CA_PEM> pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --use-list=nexus.list -d "<SUPA_SESSION_URL>" nexus.dump
   ```
3. Verify the copy **before migrating**. It is read-only on both sides and compares every table's row count, every sequence and the last migration; it exits 0 only when everything matches:
   ```bash
   SOURCE_DATABASE_URL="<NEON_URL>" TARGET_DATABASE_URL="<SUPA_SESSION_URL>" DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:verify-cutover
   ```
   Any mismatch stops the cut-over until it is explained.
4. Migrate and seed the reference data:
   ```bash
   export NODE_ENV=production MIGRATE_DATABASE_URL="<SUPA_SESSION_URL>" DATABASE_CA_CERT="$(cat <CA_PEM>)"
   npm run db:migrate:status && npm run db:migrate && npm run db:seed:reference
   ```
   Current production predates the migration runner, so this applies `0000` (idempotent on the existing schema) through `0506`. Some migrations change data as well as schema (`0002` maps roles, `0101` adds the platform organisation, `0301` renames the old `reports` table to `reports_legacy`), so a second `db:verify-cutover` run now also reports those differences, beside the expected new tables and `schema_migrations` rows. The copy itself was proven in step 3.
5. Relabel the organisations, which Neon stores as region `us`, to the new primary `apac`; otherwise they answer 503 `region_unavailable`. Dry run first, then apply; the apply writes one `platform_audit_log` row per organisation:
   ```bash
   RELABEL_DATABASE_URL="<SUPA_SESSION_URL>" PRIMARY_DATA_REGION=apac DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:relabel-region -- --operator <you>@aeiforo.com --reason "moved to Supabase Singapore"
   RELABEL_DATABASE_URL="<SUPA_SESSION_URL>" PRIMARY_DATA_REGION=apac DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:relabel-region -- --operator <you>@aeiforo.com --reason "moved to Supabase Singapore" --apply
   ```
   `--from` defaults to `us`, and NULL counts as `us`.
6. Public tokens: `0505` indexed every token in this database. With a single region there is nothing else to index; confirm it with the dry run:
   ```bash
   NODE_ENV=production DATABASE_URL="<SUPA_SESSION_URL>" PRIMARY_DATA_REGION=apac DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:backfill-public-tokens
   ```
   `-- --apply` writes index rows for tokens held in other regions' databases, when `DATABASE_URL_<REGION>` variables are set.
7. Optional housekeeping, at any time later: move file bytes still held in rows into Storage (dry run, then `-- --apply`; each object is read back and hash-checked before the row is pointed at it):
   ```bash
   NODE_ENV=production DATABASE_URL="<SUPA_SESSION_URL>" DATABASE_CA_CERT="$(cat <CA_PEM>)" SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service key> npm run storage:backfill
   ```

**C. Deploy**
1. Merge the release into `main`. **This is the production deploy**: Vercel builds `main` with the new environment, and CI runs the seven gates and then `migrate`, which finds nothing pending.
2. The new session format (12-hour tokens carrying `tv`) signs every user out once.

**D. Post-deploy checks**
- `GET /api/health`: `ok: true`, `db.schemaVersion = 0508_ai_platform`, `dataRegions.primary = apac`, `integrations.storage.provider = supabase`, `integrations.email.provider = graph`, region `sin1`.
- The responses on `/login` carry the CSP and HSTS headers (§6).
- **The demo accounts stay, read-only.** The old `/api/setup` created demo users in production with the published password `demo2026` (at least `admin@aeiforo.com`). `0506` marks the organisation `00000000-0000-0000-0000-000000000001` (Aeiforo Group) as the public demo; confirm with the first query below that it holds those users. From then on every session in it is read-only (§7.10), and visitors explore it from the login page without a password. Still rotate every persona's password to a random value nobody keeps (nobody needs it, because the demo button signs in without one), and deactivate any account that should not appear as a persona:
  ```sql
  SELECT u.id, u.email, u.is_active FROM users u JOIN organisations o ON o.id = u.org_id WHERE o.is_public_demo;
  SELECT id, email, org_id, is_active FROM users WHERE email LIKE '%@aeiforo-cn.example';
  ```
  Rename the demo to the Aeiforo names (§4, "Renaming an existing database") before those checks; the second query above finds the mainland demo accounts only after it. Read the dry run, then apply:
  ```bash
  NODE_ENV=production MIGRATE_DATABASE_URL="<SUPA_SESSION_URL>" DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:demo:rebrand
  NODE_ENV=production MIGRATE_DATABASE_URL="<SUPA_SESSION_URL>" DATABASE_CA_CERT="$(cat <CA_PEM>)" npm run db:demo:rebrand -- --apply --operator <you>@aeiforo.com
  ```
  The dry run also prints the demo's `logo_url`, which the tool does not change: replace it by hand if it is not an Aeiforo or Nexus mark. A frozen or published report version of the demo that still carries a retired name is listed under "Left as they are"; withdraw it and publish a new version from the renamed draft.
  Then check that `GET /api/auth/demo` lists the expected personas and that a write from one of them answers 403 `demo_read_only`. Any Aeiforo China accounts found in production should be deactivated or have their passwords reset. `db:seed:demo` refuses production, so the demo data is never re-created there; set `PUBLIC_DEMO=off` to hide the entry.
- **Grant the first platform operator** (Nexus staff only) with SQL run by an engineer, then enrol TOTP; the console refuses the session until then (403 `operator_mfa_required`):
  ```sql
  INSERT INTO users (id, org_id, email, name, password_hash, locale)
  VALUES (gen_random_uuid(), '00000000-0000-0000-0000-0000000a0000', '<staff email>', '<name>', '<bcrypt hash>', 'en');
  INSERT INTO platform_operators (user_id, granted_by, note) SELECT id, '<engineer>', '<ticket>' FROM users WHERE email = '<staff email>';
  ```
- The operator signs in to `/console`, provisions a test tenant, accepts the admin invitation (the email arrives through Microsoft 365) and walks the setup checklist to kickoff, including one evidence upload and download (Supabase Storage).
- A self-serve sign-up with a real mailbox: the code arrives and the setup checklist shows the trial banner; "Request full platform" reaches `SALES_NOTIFY_EMAIL`; the operator converts it in `/console`.
- An existing published report's `/verify/:token` link still verifies.
- The next morning: both crons have run (Vercel cron logs).
- Suspend the test tenants afterwards.

**E. Rollback plan**
- Vercel instant rollback restores the previous deployment, which keeps the environment it was built with and so points at Neon again. Lift the read-only setting on Neon first. Anything written to Supabase after the switch is not in Neon and must be reconciled by hand, so decide quickly.
- Migrations are forward-only: never roll the Supabase schema back; fix forward.
- Keep Neon read-only and untouched until the release is signed off; only then retire it.

## 14. Status and known limitations

**Built**
- **Tenancy and onboarding**: the operator console and provisioning, suspension, consented support access, invitations end to end, one server-checked setup checklist, and the self-serve free trial with full-platform requests, conversion, extension and read-only expiry.
- **Collection**: one pipeline with entity scope, edit-conflict protection, named reviewer/approver, 归口部门, due dates from the cut-off, 催办 and daily escalation, immutable hashed approvals, and direct-to-storage evidence.
- **Reports**: the lifecycle from section authoring with live citations through freeze, sign-off, board resolution, lock, publish and verify, with frozen PDF/DOCX/iXBRL/public link and the HKEX 繁體 edition.
- **Homes and China**: persona homes for every role, the zh terminology gate, the `cn` region, the ICP footer and phone sign-in.
- **Platform**: the `defineRoute` kernel with one error contract, typed registries, one permission vocabulary, the client route guard, revocable 12-hour sessions, Supabase Postgres + Storage with RLS, security headers, and CI with seven gates that migrates before production.

**Known limitations**
- **Region control plane.** Production is one region (`apac`). Session routes route tenant data by region, but some reads and writes still assume one database: the admin home's access block reads `users` through the region database, report publishing and share links write `audit_log` there, and tenant tables reference control-plane rows (users, organisations) by foreign key. Until that is split, serve another region (`eu`, `cn`) from its own deployment whose primary database is that region.
- **Sign-in.** IM sign-in (WeCom, DingTalk, Feishu) is not built. No SMS adapter ships (`server/notify/sms.ts` has none), so production phone sign-in is off. SSO sign-ins skip Nexus MFA and rely on the identity provider's. Signing out on one device only discards that device's token, which stays valid until it expires (at most 12 hours); sign out of all devices revokes server-side.
- **Account existence.** Inviting or creating a user whose email belongs to another organisation answers `email_taken`, which reveals that the address has an account somewhere (admins only, rate-limited).
- **SSO ownership.** A WorkOS connection or domain is bound to the first organisation that claims it; ownership is not verified beyond that (for example by domain verification).
- **Uploads.** Evidence files are checked by size, extension and declared type, not by magic-byte sniffing (assurance statements are checked for the PDF signature).
- **Connectors.** API-key and key-pair connectors (NetSuite, Snowflake, AWS, Generic REST) cannot be set up in the app; use CSV import. The OAuth connectors for SAP, Oracle and Workday serve one customer tenant per deployment (the base-URL variables).
- **Outputs and factors.** iXBRL is not certified (structural validation only). PCAF fallback factors and spend-based Scope 3 factors are illustrative. Only Scope 3 Categories 1, 6 and 7 are computed on the server.
- **Not built yet.** Report corrections (v1.1 with a superseded banner), must-fix review comments, a tie-out workbook, MFA step-up on sign and publish, and an e-seal; an assurance workspace (PBC, sampling, findings); account deletion (GDPR erasure); linked-data propagation between frameworks (`server/collection/propagate.ts` is not wired in); Excel RACI import, a kickoff gate on unassigned items and watchers; a multi-year emissions history API for the targets pathway. There is no scenario analysis, transition-plan modeller, peer benchmarking, LCA/PCF or CBAM. SOC 2 and ISO 27001 have not started.
- **Type strictness.** `tsconfig.api.json` has `noUncheckedIndexedAccess`; the web `tsconfig.json` does not yet (534 errors in 137 files, measured on 2026-12-22). `noPropertyAccessFromIndexSignature` is deferred in both (about 2,000 errors: 1,321 web and 692 server; stylistic).
- **Housekeeping.** The ESLint baseline still carries 607 legacy problems (it may only go down), and knip reports unused exports (informational). The legacy `data_value` / `audit_event` tables stay read-only for old rows.

## Licence

Proprietary. © Aeiforo Ltd. All rights reserved.
