/**
 * Shared env loader for local tooling (dev-api, seeds, migrations, backfills).
 *
 * Load order — first file to define a key wins, and anything already exported
 * in the shell wins over both (dotenv never overrides):
 *   1. .env.development.local   (gitignored; local Postgres + dev secrets)
 *   2. .env                     ONLY when the shell already has NODE_ENV=production.
 *      `.env` may hold production credentials, so local tooling never reads it.
 *
 * Guard: outside NODE_ENV=production, refuse to run when any database URL
 * (DATABASE_URL, the regional URLs, MIGRATE_DATABASE_URL) points anywhere but
 * this machine, unless NEXUS_ALLOW_REMOTE_DB=1 is set explicitly. This stops a
 * missing/incomplete .env.development.local from silently falling through to
 * the production (Supabase) database.
 */
import { config as loadDotenv } from 'dotenv'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLocalDbUrl } from '../server/platform/pgSql.js'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const LOCAL_ENV_FILE = join(ROOT, '.env.development.local')
export const BASE_ENV_FILE = join(ROOT, '.env')

const DB_URL_KEYS = [
  'DATABASE_URL',
  'DATABASE_URL_EU',
  'DATABASE_URL_APAC',
  'DATABASE_URL_CN',
  'MIGRATE_DATABASE_URL',
] as const

export function dbHost(url: string | undefined): string {
  if (!url) return '(unset)'
  try {
    return new URL(url).hostname || '(unix socket)'
  } catch {
    return '(unparseable)'
  }
}

/** True for a set URL that does not point at a Postgres on this machine (unparseable counts as remote). */
export function isRemoteDbUrl(url: string | undefined): boolean {
  return !!url && !isLocalDbUrl(url)
}

/** Throws (with a readable message) if the env would let local tooling hit a remote database. */
export function assertNoRemoteDb(
  env: Record<string, string | undefined> = process.env,
  context = 'this command',
): void {
  if (env.NODE_ENV === 'production') return
  if (env.NEXUS_ALLOW_REMOTE_DB === '1') return
  const offenders = DB_URL_KEYS.filter((k) => isRemoteDbUrl(env[k]))
  if (offenders.length === 0) return
  const detail = offenders.map((k) => `  ${k} → ${dbHost(env[k])}`).join('\n')
  throw new Error(
    `Refusing to run ${context}: a remote database is configured outside production.\n${detail}\n` +
      `Create .env.development.local with DATABASE_URL=postgresql://<user>@localhost:5432/nexus_dev ` +
      `(see .env.local.example), or set NEXUS_ALLOW_REMOTE_DB=1 if you really mean to target a remote DB.`,
  )
}

/**
 * The env files local tooling may read, in precedence order. `.env` (which may
 * hold production credentials) is eligible only when NODE_ENV=production is
 * already set in the shell — a file can never opt itself into production.
 */
export function envFilesFor(env: Record<string, string | undefined> = process.env): string[] {
  return env.NODE_ENV === 'production' ? [LOCAL_ENV_FILE, BASE_ENV_FILE] : [LOCAL_ENV_FILE]
}

/** Load the env files allowed by `envFilesFor`, then apply the remote-DB guard (exits on failure). */
export function loadLocalEnv(context?: string): { files: string[] } {
  const files = envFilesFor(process.env).filter((f) => existsSync(f))
  if (files.length) loadDotenv({ path: files, quiet: true })
  try {
    assertNoRemoteDb(process.env, context)
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('\n✗ ' + (e instanceof Error ? e.message : String(e)) + '\n')
    process.exit(1)
  }
  return { files }
}

/** True when DATABASE_URL points at a Postgres on this machine. */
export function isLocalUrl(url: string | undefined): boolean {
  return !!url && isLocalDbUrl(url)
}
