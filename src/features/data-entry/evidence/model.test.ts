import type { QuestionAssignment } from '../api'
import { evidenceRows, evidenceStats } from './model'

const a = (id: string, status: QuestionAssignment['status'], files: number, last = '2026-01-01', code = id) =>
  ({
    id,
    status,
    evidence_ids: Array.from({ length: files }, (_, i) => `${id}-f${i}`),
    last_updated: last,
    gri_code: code,
    line_item: `Item ${id}`,
  }) as QuestionAssignment

describe('evidence model', () => {
  const rows = [
    a('a', 'approved', 2, '2026-03-01'),
    a('b', 'submitted', 0),
    a('c', 'in_progress', 1, '2026-05-01'),
    a('d', 'reviewed', 0),
  ]
  it('counts files, evidenced disclosures and coverage of submitted values', () => {
    expect(evidenceStats(rows)).toEqual({ files: 3, disclosures: 2, submitted: 3, missing: 2, coverage: 33 })
    expect(evidenceStats([a('x', 'in_progress', 0)]).coverage).toBeNull()
  })
  it('lists evidenced rows newest first, or submitted rows missing evidence', () => {
    expect(evidenceRows(rows, 'attached', '', 'en').map((r) => r.id)).toEqual(['c', 'a'])
    expect(
      evidenceRows(rows, 'missing', '', 'en')
        .map((r) => r.id)
        .sort(),
    ).toEqual(['b', 'd'])
  })
  it('searches by code or wording', () => {
    expect(evidenceRows(rows, 'attached', 'item a', 'en').map((r) => r.id)).toEqual(['a'])
  })
})
