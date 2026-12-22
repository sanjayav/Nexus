/**
 * Public token → region routing (db/migrations/0505_token_routing.sql).
 *
 * A public link (report verification QR code, report share link, assurance
 * upload link) carries only a random token; it does not name its
 * organisation. The control plane keeps `public_token_index`
 * (kind, SHA-256 of the token → organisation), written when the token is
 * issued, so a public request finds the organisation's region with one
 * primary lookup and reads the token's row from that region's database only.
 * The region comes from organisations.region at lookup time, so a region
 * relabel moves the tokens with their organisation.
 *
 * Tokens issued before the index existed and held outside the primary
 * database are indexed by scripts/backfill-public-tokens.ts; until then a
 * miss falls back to scanning the configured regions and repairs the index
 * when the token is found.
 */
import { createHash } from 'node:crypto'
import { configuredRegions, getDb, orgRegion, type Sql } from './db.js'
import { log } from '../http/log.js'

export type PublicTokenKind = 'report_verify' | 'report_share' | 'assurance_upload'

export const PUBLIC_TOKEN_KINDS: readonly PublicTokenKind[] = ['report_verify', 'report_share', 'assurance_upload']

/** Hex SHA-256 of a token: the only form the index stores. */
export function tokenSha256(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/**
 * Record a newly issued token (idempotent). Call before the token's own row
 * is committed: an entry whose row never lands only makes a lookup answer
 * "not found", while a row without an entry would cost a region scan.
 */
export async function indexPublicToken(
  kind: PublicTokenKind,
  token: string,
  orgId: string,
  primary: Sql = getDb(),
): Promise<void> {
  await primary`
    INSERT INTO public_token_index (kind, token_sha256, org_id)
    VALUES (${kind}, ${tokenSha256(token)}, ${orgId})
    ON CONFLICT (kind, token_sha256) DO NOTHING
  `
}

/** Drop a token that can no longer be used (signed or withdrawn assurance request). */
export async function forgetPublicToken(kind: PublicTokenKind, token: string, primary: Sql = getDb()): Promise<void> {
  await primary`DELETE FROM public_token_index WHERE kind = ${kind} AND token_sha256 = ${tokenSha256(token)}`
}

interface IndexHit {
  org_id: string
  region: string | null
}

/** The organisation and region a token belongs to, from the control plane; undefined when not indexed. */
export async function lookupPublicToken(
  kind: PublicTokenKind,
  token: string,
  primary: Sql = getDb(),
): Promise<IndexHit | undefined> {
  const rows = (await primary`
    SELECT t.org_id, o.region
      FROM public_token_index t
      JOIN organisations o ON o.id = t.org_id
     WHERE t.kind = ${kind} AND t.token_sha256 = ${tokenSha256(token)}
     LIMIT 1
  `) as IndexHit[]
  return rows.at(0)
}

/** Every configured region's database once (two regions may share one database), primary first. */
export function regionDatabases(): Sql[] {
  const seen = new Set<Sql>()
  for (const r of configuredRegions()) seen.add(getDb(r))
  return [...seen]
}

export interface Located<T> {
  /** The region database the row was read from (and must be written to). */
  sql: Sql
  row: T
}

/**
 * Find the row behind a public token.
 *
 * Indexed token → only its organisation's region database is read (`find`
 * receives that database; a row of another organisation is ignored).
 * Not indexed → the configured regions are scanned, primary first, and the
 * index is repaired on a hit. `find` must select `org_id`.
 */
export async function findByPublicToken<T extends { org_id: string }>(
  kind: PublicTokenKind,
  token: string,
  find: (sql: Sql) => Promise<T | undefined>,
): Promise<Located<T> | null> {
  const primary = getDb()
  const hit = await lookupPublicToken(kind, token, primary)
  if (hit) {
    const sql = getDb(orgRegion(hit.region))
    const row = await find(sql)
    return row && row.org_id === hit.org_id ? { sql, row } : null
  }
  for (const sql of regionDatabases()) {
    const row = await find(sql)
    if (!row) continue
    try {
      await indexPublicToken(kind, token, row.org_id, primary)
      log.info('public token index repaired', { kind, orgId: row.org_id })
    } catch (err) {
      // The read already succeeded; a failed repair only costs the next lookup a scan.
      log.warn('public token index repair failed', { kind, orgId: row.org_id, err })
    }
    return { sql, row }
  }
  return null
}

export interface BackfillCounts {
  /** Tokens found in the region database, per kind. */
  found: Record<PublicTokenKind, number>
  /** Index rows written (the rest were indexed already or belong to an organisation the control plane does not know). */
  indexed: number
}

/**
 * Index every live public token held in `region` on the control plane
 * (`primary`). Idempotent; used by scripts/backfill-public-tokens.ts for
 * region databases other than the primary (the migration indexes the
 * primary's own tokens). With `apply: false` only counts.
 */
export async function backfillPublicTokenIndex(
  primary: Sql,
  region: Sql,
  opts: { apply: boolean },
): Promise<BackfillCounts> {
  const rows = (await region`
    SELECT 'report_verify' AS kind, verification_token AS token, org_id FROM report_artifacts
     WHERE verification_token IS NOT NULL AND org_id IS NOT NULL
    UNION ALL
    SELECT 'report_share', token, org_id FROM report_share_links WHERE org_id IS NOT NULL
    UNION ALL
    SELECT 'assurance_upload', upload_token, org_id FROM assurance_requests
     WHERE upload_token IS NOT NULL AND org_id IS NOT NULL
  `) as Array<{ kind: PublicTokenKind; token: string; org_id: string }>
  const found: Record<PublicTokenKind, number> = { report_verify: 0, report_share: 0, assurance_upload: 0 }
  for (const r of rows) found[r.kind]++
  if (!opts.apply || rows.length === 0) return { found, indexed: 0 }
  let indexed = 0
  const BATCH = 500
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH)
    const written = (await primary`
      INSERT INTO public_token_index (kind, token_sha256, org_id)
      SELECT x.kind, x.token_sha256, x.org_id
        FROM unnest(${part.map((r) => r.kind)}::text[], ${part.map((r) => tokenSha256(r.token))}::text[], ${part.map((r) => r.org_id)}::uuid[])
             AS x(kind, token_sha256, org_id)
       WHERE EXISTS (SELECT 1 FROM organisations o WHERE o.id = x.org_id)
      ON CONFLICT (kind, token_sha256) DO NOTHING
      RETURNING 1 AS ok
    `) as Array<{ ok: number }>
    indexed += written.length
  }
  return { found, indexed }
}
