/**
 * Shared env loader for local tooling (dev-api, seeds, migrations, backfills).
 *
 * Load order — first file to define a key wins, and anything already exported
 * in the shell wins over both (dotenv never overrides):
 *   1. .env.development.local   (gitignored; local Postgres + dev secrets)
 *   2. .env                     (may point at production — legacy fallback)
 *
 * Guard: outside NODE_ENV=production, refuse to run when any DATABASE_URL*
 * resolves to a Neon host, unless NEXUS_ALLOW_REMOTE_DB=1 is set explicitly.
 * This stops a missing/incomplete .env.development.local from silently
 * falling through to the production database.
 */
import { config as loadDotenv } from 'dotenv'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLocalDbUrl } from '../api/_pgSql.js'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const LOCAL_ENV_FILE = join(ROOT, '.env.development.local')
export const BASE_ENV_FILE = join(ROOT, '.env')

const DB_URL_KEYS = ['DATABASE_URL', 'DATABASE_URL_EU', 'DATABASE_URL_APAC'] as const

export function dbHost(url: string | undefined): string {
  if (!url) return '(unset)'
  try { return new URL(url).hostname || '(unix socket)' } catch { return '(unparseable)' }
}

export function isRemoteNeonUrl(url: string | undefined): boolean {
  return /(^|\.)neon\.(tech|com)$/i.test(dbHost(url))
}

/** Throws (with a readable message) if the env would let local tooling hit a remote Neon DB. */
export function assertNoRemoteDb(env: Record<string, string | undefined> = process.env, context = 'this command'): void {
  if (env.NODE_ENV === 'production') return
  if (env.NEXUS_ALLOW_REMOTE_DB === '1') return
  const offenders = DB_URL_KEYS.filter(k => isRemoteNeonUrl(env[k]))
  if (offenders.length === 0) return
  const detail = offenders.map(k => `  ${k} → ${dbHost(env[k])}`).join('\n')
  throw new Error(
    `Refusing to run ${context}: a Neon (remote) database is configured outside production.\n${detail}\n` +
    `Create .env.development.local with DATABASE_URL=postgresql://<user>@localhost:5432/nexus_dev ` +
    `(see .env.local.example), or set NEXUS_ALLOW_REMOTE_DB=1 if you really mean to target a remote DB.`,
  )
}

/** Load .env.development.local then .env, then apply the remote-DB guard (exits on failure). */
export function loadLocalEnv(context?: string): { files: string[] } {
  const files = [LOCAL_ENV_FILE, BASE_ENV_FILE].filter(f => existsSync(f))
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
