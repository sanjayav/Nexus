/**
 * Report lifecycle rules (shared/reports): canonical hashing, citation
 * staleness, section and report gates, board-date validation, outlines and
 * value formatting.
 */
import { createHash } from 'node:crypto'
import { canonicalJson } from '../../../shared/reports/canonical'
import {
  canFinaliseSection,
  canFreeze,
  canLock,
  canPublish,
  canSign,
  canStartReadThrough,
  canSubmitSection,
  citationStatus,
  civilDate,
  sectionEditable,
  validateBoardResolution,
  versionLabel,
  type ReportFacts,
  type SectionFacts,
  type VersionFacts,
} from '../../../shared/reports/lifecycle'
import { OUTLINE_TEMPLATES, reportTitle, selectSections, templateForMarket } from '../../../shared/reports/outlines'
import { formatCitedValue, pendingPlaceholder, toDecimalString } from '../../../shared/reports/format'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const gates = (r: { ok: boolean; failures?: Array<{ gate: string }> }) => (r.ok ? [] : r.failures!.map((f) => f.gate))

describe('canonical JSON', () => {
  it('is independent of key order and drops undefined (JSONB round trip)', () => {
    const a = { b: 1, a: { y: [1, { q: 'x', p: null }], x: 'z' }, u: undefined }
    const b = JSON.parse(JSON.stringify({ a: { x: 'z', y: [1, { p: null, q: 'x' }] }, b: 1 }))
    expect(canonicalJson(a)).toBe(canonicalJson(b))
    expect(canonicalJson(a)).toBe('{"a":{"x":"z","y":[1,{"p":null,"q":"x"}]},"b":1}')
  })
  it('changes the hash when any value changes (tamper evidence)', () => {
    const c = { sections: [{ id: 's', body: { v: 1, blocks: [] } }], citations: [{ id: 'c', value: '273744' }] }
    const tampered = structuredClone(c)
    tampered.citations[0].value = '273745'
    expect(sha(canonicalJson(c))).not.toBe(sha(canonicalJson(tampered)))
  })
  it('refuses non-finite numbers', () => {
    expect(() => canonicalJson({ x: Number.NaN })).toThrow()
  })
})

describe('citation status (stale detection)', () => {
  const src = (approved: boolean, fingerprint: string | null, exists = true) => ({
    exists,
    inScope: exists,
    approved,
    fingerprint,
  })
  it('ok while the source still has the pinned approval hash', () => {
    expect(citationStatus({ fingerprint: 'h1' }, src(true, 'h1'))).toBe('ok')
  })
  it('changed when the source was re-approved with another hash', () => {
    expect(citationStatus({ fingerprint: 'h1' }, src(true, 'h2'))).toBe('changed')
  })
  it('reopened when the source is no longer approved', () => {
    expect(citationStatus({ fingerprint: 'h1' }, src(false, null))).toBe('reopened')
  })
  it('unapproved / available when never pinned', () => {
    expect(citationStatus({ fingerprint: null }, src(false, null))).toBe('unapproved')
    expect(citationStatus({ fingerprint: null }, src(true, 'h3'))).toBe('available')
  })
  it('missing when the source row is gone or out of the report year', () => {
    expect(citationStatus({ fingerprint: 'h1' }, src(true, 'h1', false))).toBe('missing')
  })
})

const body = (text: string, cite?: string) => ({
  v: 1 as const,
  blocks: [
    {
      id: 'b',
      type: 'p' as const,
      runs: [{ t: 'text' as const, text }, ...(cite ? [{ t: 'cite' as const, id: cite }] : [])],
    },
  ],
})

describe('section gates', () => {
  const base: SectionFacts = {
    status: 'drafting',
    body: body('排放为 ', 'c1'),
    citations: [{ id: 'c1', status: 'ok', label: '范围二' }],
    editors: ['author'],
    submittedBy: 'author',
  }
  it('S1: an unapproved citation blocks submission', () => {
    expect(
      gates(canSubmitSection({ ...base, citations: [{ id: 'c1', status: 'unapproved', label: '电力' }] })),
    ).toEqual(['S1'])
  })
  it('S3: an empty section cannot be submitted', () => {
    expect(gates(canSubmitSection({ ...base, body: body('   '), citations: [] }))).toEqual(['S3'])
  })
  it('S6: a stale citation blocks submit and finalise', () => {
    const stale = { ...base, citations: [{ id: 'c1', status: 'changed' as const, label: '范围二' }] }
    expect(gates(canSubmitSection(stale))).toEqual(['S6'])
    expect(gates(canFinaliseSection(stale, 'reviewer'))).toEqual(['S6'])
  })
  it('S7: four-eyes — an editor or the submitter cannot finalise', () => {
    expect(gates(canFinaliseSection(base, 'author'))).toEqual(['S7'])
    expect(gates(canFinaliseSection({ ...base, editors: [], submittedBy: 'x' }, 'x'))).toEqual(['S7'])
    expect(canFinaliseSection(base, 'reviewer').ok).toBe(true)
  })
  it('sections are editable only while drafting or reading through', () => {
    expect(sectionEditable('drafting', 'returned')).toBe(true)
    expect(sectionEditable('in_review', 'final')).toBe(false)
    expect(sectionEditable('pending_signoff', 'drafting')).toBe(false)
  })
})

describe('report gates', () => {
  const facts = (over: Partial<ReportFacts> = {}): ReportFacts => ({
    state: 'in_review',
    ownerId: 'owner',
    signatoryIds: ['signer'],
    sections: [{ id: 's1', status: 'final', ownerId: 'author', staleCount: 0, number: '1' }],
    contentHash: 'h',
    receipts: [
      { userId: 'owner', contentHash: 'h' },
      { userId: 'author', contentHash: 'h' },
    ],
    ...over,
  })
  it('R1: read-through needs every section submitted', () => {
    expect(
      gates(
        canStartReadThrough(
          facts({
            state: 'drafting',
            sections: [{ id: 's1', status: 'drafting', ownerId: 'a', staleCount: 0, number: '5.1' }],
          }),
        ),
      ),
    ).toEqual(['R1'])
    expect(
      canStartReadThrough(
        facts({
          state: 'drafting',
          sections: [{ id: 's1', status: 'in_review', ownerId: 'a', staleCount: 0, number: '5.1' }],
        }),
      ).ok,
    ).toBe(true)
  })
  it('R2 + R6 + RS gate the freeze', () => {
    expect(canFreeze(facts(), 'owner').ok).toBe(true)
    expect(
      gates(
        canFreeze(
          facts({ sections: [{ id: 's1', status: 'in_review', ownerId: 'author', staleCount: 1, number: '1' }] }),
          'owner',
        ),
      ),
    ).toEqual(['R2', 'R2'])
    expect(gates(canFreeze(facts({ receipts: [{ userId: 'owner', contentHash: 'old' }] }), 'owner'))).toEqual(['R6'])
    expect(gates(canFreeze(facts({ signatoryIds: [] }), 'owner'))).toEqual(['RS'])
    expect(gates(canFreeze(facts(), 'signer'))).toEqual(['RS'])
  })
})

describe('sign, lock, publish', () => {
  const v = (over: Partial<VersionFacts> = {}): VersionFacts => ({
    state: 'candidate',
    contentHash: 'H',
    recomputedHash: 'H',
    frozenBy: 'owner',
    frozenAt: '2026-11-01T02:00:00Z',
    signatures: [],
    boardMeetingDate: null,
    staleSources: 0,
    ...over,
  })
  it('a signatory signs the presented hash; the freezer cannot sign (L2)', () => {
    expect(canSign(v(), ['signer'], 'signer', 'H').ok).toBe(true)
    expect(gates(canSign(v(), ['signer'], 'owner', 'H'))).toEqual(['signatory', 'L2'])
    expect(gates(canSign(v(), ['signer'], 'signer', 'X'))).toEqual(['hash_mismatch'])
  })
  it('tampered content (L4) or a changed source refuses signing and locking', () => {
    expect(gates(canSign(v({ recomputedHash: 'T' }), ['signer'], 'signer', 'H'))).toEqual(['L4'])
    expect(
      gates(
        canLock(
          v({
            staleSources: 1,
            signatures: [{ signerId: 'signer', contentHash: 'H', voided: false }],
            boardMeetingDate: '2026-11-02',
          }),
          ['signer'],
        ),
      ),
    ).toEqual(['L4'])
  })
  it('lock needs every signature on this hash (L1) and the board resolution (L3)', () => {
    expect(gates(canLock(v(), ['signer']))).toEqual(['L1', 'L3'])
    const voided = v({
      signatures: [{ signerId: 'signer', contentHash: 'H', voided: true }],
      boardMeetingDate: '2026-11-02',
    })
    expect(gates(canLock(voided, ['signer']))).toEqual(['L1'])
    expect(
      canLock(
        v({ signatures: [{ signerId: 'signer', contentHash: 'H', voided: false }], boardMeetingDate: '2026-11-02' }),
        ['signer'],
      ).ok,
    ).toBe(true)
  })
  it('publish: locked only (P1), two people (P2), not before the board or annual report (P3)', () => {
    const locked = v({
      state: 'locked',
      signatures: [{ signerId: 'signer', contentHash: 'H', voided: false }],
      boardMeetingDate: '2026-11-04',
    })
    expect(canPublish(locked, 'owner', '2026-11-05', null).ok).toBe(true)
    expect(gates(canPublish({ ...locked, state: 'candidate' }, 'owner', '2026-11-05', null))).toEqual(['P1'])
    expect(gates(canPublish(locked, 'owner', '2026-11-03', null))).toEqual(['P3'])
    expect(gates(canPublish(locked, 'owner', '2026-11-05', '2027-03-28'))).toEqual(['P3'])
    expect(gates(canPublish(v({ state: 'locked', frozenBy: 'solo' }), 'solo', '2026-11-05', null))).toEqual(['P2'])
  })
  it('board resolution: valid date, not in the future, not before the freeze', () => {
    expect(validateBoardResolution('2026-11-03', '2026-11-01', '2026-11-05').ok).toBe(true)
    expect(gates(validateBoardResolution('2026-11-06', '2026-11-01', '2026-11-05'))).toEqual(['L3'])
    expect(gates(validateBoardResolution('2026-10-31', '2026-11-01', '2026-11-05'))).toEqual(['L3'])
    expect(gates(validateBoardResolution('2026-13-40', '2026-11-01', '2026-11-05'))).toEqual(['L3'])
  })
  it('civil dates follow the organisation time zone (Beijing for CN)', () => {
    expect(civilDate('2026-11-04T17:30:00Z', 'Asia/Shanghai')).toBe('2026-11-05')
    expect(civilDate('2026-11-04T17:30:00Z', 'UTC')).toBe('2026-11-04')
  })
  it('version labels', () => {
    expect(versionLabel(1, 0, 2)).toBe('v1.0-rc2')
    expect(versionLabel(1, 0, null)).toBe('v1.0')
  })
})

describe('outlines and formatting', () => {
  it('CN orgs get the exchange outline with mandatory climate and materiality chapters', () => {
    expect(templateForMarket('CN')).toBe('cn-sse')
    expect(templateForMarket('GB')).toBe('gri')
    const mandatory = OUTLINE_TEMPLATES['cn-sse'].sections.filter((s) => s.mandatory).map((s) => s.key)
    expect(mandatory).toEqual(['about', 'materiality', 'climate'])
    expect(selectSections('cn-sse', ['chair']).map((s) => s.key)).toEqual(['about', 'chair', 'materiality', 'climate'])
  })
  it('zh titles say 年度, never FY or 财年', () => {
    expect(reportTitle(2026, 'zh', 'cn-sse')).toBe('2026 年度可持续发展报告')
    expect(reportTitle(2026, 'zh', 'hkex-esg')).toBe('2026 年度环境、社会及管治报告')
    for (const s of OUTLINE_TEMPLATES['cn-sse'].sections)
      expect(`${s.chapter.zh}${s.title.zh}`).not.toMatch(/FY|财年|利益相关者|「|」/)
  })
  it('prints figures with their unit in the report language', () => {
    expect(formatCitedValue('273744', 'tCO2e', 'zh')).toBe('273,744 吨二氧化碳当量')
    expect(formatCitedValue('273744', 'tCO2e', 'en')).toBe('273,744 tCO₂e')
    expect(formatCitedValue('58.4', 't', 'zh')).toBe('58.4 吨')
    expect(formatCitedValue('28', '%', 'en')).toBe('28%')
    expect(pendingPlaceholder('范围二排放', 'zh')).toBe('【待审定数据：范围二排放】')
    expect(toDecimalString('58.40')).toBe('58.4')
    expect(toDecimalString('100.0')).toBe('100')
    expect(toDecimalString('abc')).toBeNull()
  })
})
