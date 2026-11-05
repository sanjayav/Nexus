/**
 * AI extraction accept — POST /api/ai/accept-extraction
 *
 * Marks an `ai_extractions` row as accepted by the current user and links it
 * to the assignment whose value the user is about to save. Pure audit-trail
 * bookkeeping: the value itself travels through update-assignment.
 *
 * Org-scoped: the extraction's evidence must belong to the caller's org
 * (evidence.org_id, or the legacy data_value owner predicate), and so must
 * the assignment.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import { cors, requirePermission } from '../_auth.js'
import { getDb } from '../_db.js'

const schema = z.object({
  extractionId: z.guid(),
  assignmentId: z.guid(),
})

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const token = await requirePermission(req, res, 'data.upload')
  if (!token) return

  let body: z.infer<typeof schema>
  try {
    body = schema.parse(req.body)
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
    throw e
  }

  const sql = getDb()

  const ownership = (await sql`
    SELECT ax.id
    FROM ai_extractions ax
    LEFT JOIN evidence e ON e.id = ax.evidence_id
    LEFT JOIN data_value dv ON dv.id = e.data_value_id
    LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
    LEFT JOIN users eu ON eu.id = dv.entered_by
    WHERE ax.id = ${body.extractionId}
      AND (e.org_id = ${token.org}
           OR (e.org_id IS NULL AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${token.org}))
    LIMIT 1
  `) as Array<{ id: string }>
  if (ownership.length === 0) return res.status(404).json({ error: 'Extraction not found' })

  const updated = (await sql`
    UPDATE ai_extractions
    SET accepted = true, accepted_by = ${token.sub}, accepted_at = now(), assignment_id = ${body.assignmentId}
    WHERE id = ${body.extractionId}
      AND EXISTS (SELECT 1 FROM question_assignments qa WHERE qa.id = ${body.assignmentId} AND qa.org_id = ${token.org})
    RETURNING id
  `) as Array<{ id: string }>
  if (updated.length === 0) return res.status(404).json({ error: 'Assignment not found' })

  return res.status(200).json({ ok: true })
}
