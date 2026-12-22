/**
 * Placing an accepted AI draft into a report section (POST /api/ai/insert-draft).
 *
 * The draft's runs become section blocks: paragraphs of text, with every
 * cited value as a report citation (`cite` run) pinned to its approval, so
 * the figure in the report is the stored one and goes stale with it. The
 * section is saved through the report lifecycle's own saveSection — the same
 * rules as typing in the editor (who may edit, section state, revision check,
 * edit lease, citation scope). Which blocks hold AI-generated text is
 * recorded (ai_draft_insertions) so the label stays with the content.
 */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { aiCitationSchema, aiDraftSegmentSchema, type AiDraftSegment } from '../../shared/contracts/ai.js'
import type { ReportBlockInput } from '../../shared/contracts/reports.js'

const storedSegments = z.array(aiDraftSegmentSchema)
const storedCitations = z.array(aiCitationSchema)

export interface DraftBlocks {
  blocks: ReportBlockInput[]
  /** Report citations to create: one per cited run. */
  newCitations: Array<{ id: string; assignmentId: string }>
}

type Run = ReportBlockInput['runs'][number]

/**
 * Stored draft → report blocks. Paragraphs are split on blank lines; a
 * paragraph starting with "## " is a heading. A cited run whose source has no
 * assignment (it cannot be pinned) is kept as plain text.
 */
export function draftToBlocks(
  segmentsRaw: unknown,
  citationsRaw: unknown,
  newId: () => string = randomUUID,
): DraftBlocks {
  const segments: AiDraftSegment[] = storedSegments.parse(segmentsRaw ?? [])
  const assignmentOf = new Map(storedCitations.parse(citationsRaw ?? []).map((c) => [c.key, c.assignmentId ?? null]))
  const paragraphs: Run[][] = [[]]
  const newCitations: DraftBlocks['newCitations'] = []
  const current = () => paragraphs[paragraphs.length - 1] as Run[]
  const pushText = (text: string) => {
    if (!text) return
    const runs = current()
    const last = runs.at(-1)
    if (last?.t === 'text') last.text += text
    else runs.push({ t: 'text', text })
  }
  for (const seg of segments) {
    if (seg.t === 'cite') {
      const assignmentId = assignmentOf.get(seg.key)
      if (!assignmentId) {
        pushText(seg.text)
        continue
      }
      const id = newId()
      newCitations.push({ id, assignmentId })
      current().push({ t: 'cite', id })
      continue
    }
    const parts = seg.text.split(/\n{2,}/)
    parts.forEach((part, i) => {
      if (i > 0) paragraphs.push([])
      pushText(part.replace(/\n/g, ' '))
    })
  }
  const blocks: ReportBlockInput[] = []
  for (const runs of paragraphs) {
    const first = runs[0]
    let type: 'p' | 'h' = 'p'
    if (first?.t === 'text') {
      const heading = /^\s*#{1,3}\s+/.exec(first.text)
      if (heading) {
        type = 'h'
        first.text = first.text.slice(heading[0].length)
      } else first.text = first.text.replace(/^\s+/, '')
    }
    const last = runs.at(-1)
    if (last?.t === 'text') last.text = last.text.replace(/\s+$/, '')
    const kept = runs.filter((r) => r.t === 'cite' || r.text.length > 0)
    if (kept.length === 0) continue
    blocks.push({ id: `ai-${newId().replace(/-/g, '').slice(0, 20)}`, type, runs: kept })
  }
  return { blocks, newCitations }
}

export type Placement = { ok: true; blocks: ReportBlockInput[] } | { ok: false; missing: string }

/** The section's blocks with the new ones put in place: replacing blocks, after a block, or at the end. */
export function placeBlocks(
  existing: ReportBlockInput[],
  added: ReportBlockInput[],
  where: { afterBlockId?: string; replaceBlockIds?: string[] },
): Placement {
  if (where.replaceBlockIds?.length) {
    const remove = new Set(where.replaceBlockIds)
    const missing = where.replaceBlockIds.find((id) => !existing.some((b) => b.id === id))
    if (missing) return { ok: false, missing }
    // Everything before the first replaced block is kept, so that index is also the insertion point.
    const at = existing.findIndex((b) => remove.has(b.id))
    const rest = existing.filter((b) => !remove.has(b.id))
    return { ok: true, blocks: [...rest.slice(0, at), ...added, ...rest.slice(at)] }
  }
  if (where.afterBlockId) {
    const at = existing.findIndex((b) => b.id === where.afterBlockId)
    if (at < 0) return { ok: false, missing: where.afterBlockId }
    return { ok: true, blocks: [...existing.slice(0, at + 1), ...added, ...existing.slice(at + 1)] }
  }
  return { ok: true, blocks: [...existing, ...added] }
}
