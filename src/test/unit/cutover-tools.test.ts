/**
 * Cut-over tooling: the bucket plan (scripts/supabase-setup.ts) and the
 * source/target comparison (scripts/verify-cutover.ts). Pure functions only;
 * the read-only connection is exercised against Postgres in
 * src/test/node/supabase-platform.integration.test.ts.
 */
import { describe, it, expect } from 'vitest'
import { planBucket } from '../../../scripts/supabase-setup'
import { compare, type Snapshot } from '../../../scripts/verify-cutover'
import { BUCKETS } from '../../../server/platform/storage'

describe('supabase-setup — bucket plan', () => {
  const spec = BUCKETS.evidence
  it('creates a missing bucket', () => {
    expect(planBucket(spec, null)).toMatchObject({ action: 'create' })
  })
  it('leaves a matching bucket alone (MIME order does not matter)', () => {
    const current = {
      id: 'evidence',
      public: false,
      file_size_limit: spec.fileSizeLimit,
      allowed_mime_types: [...spec.allowedMimeTypes].reverse(),
    }
    expect(planBucket(spec, current)).toMatchObject({ action: 'ok', differences: [] })
  })
  it('makes a public bucket private and fixes limits', () => {
    const p = planBucket(spec, { id: 'evidence', public: true, file_size_limit: null, allowed_mime_types: null })
    expect(p.action).toBe('update')
    expect(p.differences.join(' | ')).toMatch(
      /public → private.*file_size_limit none → 5242880.*allowed_mime_types \[any\]/,
    )
  })
})

const snap = (
  tables: Record<string, number>,
  sequences: Record<string, string | null> = {},
  lastMigration: string | null = '0402_phone_sign_in',
): Snapshot => ({
  tables: new Map(Object.entries(tables)),
  sequences: new Map(Object.entries(sequences)),
  lastMigration,
})

describe('verify-cutover — compare', () => {
  it('passes identical copies, treating newer migrations on the target as expected', () => {
    const r = compare(
      snap({ users: 10, organisations: 2, schema_migrations: 12 }, { audit_seq: '40' }),
      snap(
        { users: 10, organisations: 2, schema_migrations: 14, upgrade_requests: 0 },
        { audit_seq: '40' },
        '0502_self_serve_trial',
      ),
      new Set(['upgrade_requests']),
    )
    expect(r.mismatches).toEqual([])
    expect(r.matched).toBe(2)
    expect(r.expected).toHaveLength(2)
  })

  it('flags missing tables, count differences, unknown extra tables and sequences left behind', () => {
    const r = compare(
      snap({ users: 10, evidence: 5, schema_migrations: 12 }, { s1: '100', s2: '7' }),
      snap({ users: 9, schema_migrations: 12, stray: 1 }, { s1: '99' }),
    )
    expect(r.mismatches).toEqual([
      'table users: 10 rows on the source, 9 on the target',
      'table evidence: missing on the target (5 rows on the source)',
      'table stray: only on the target (1 rows)',
      'sequence s1: source at 100, target at 99',
      'sequence s2: missing on the target',
    ])
  })

  it('accepts a target sequence that has moved past the source', () => {
    expect(compare(snap({}, { s: '5' }), snap({}, { s: '9' })).mismatches).toEqual([])
  })
})
