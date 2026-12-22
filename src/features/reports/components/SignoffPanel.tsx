import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XCircle } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import type { ReportDetail } from '../api'
import ReadThroughStep from '../builder/signoff/ReadThroughStep'
import VersionCard from '../builder/signoff/VersionCard'
import PublishedCard from '../builder/signoff/PublishedCard'
import SignoffDialogs, { type SignoffDialog } from '../builder/signoff/SignoffDialogs'

/**
 * 签批: read-through receipts → freeze into a hashed candidate → each
 * designated signatory signs THAT hash → board resolution → lock → publish.
 * Every dialog names the version and the hash it acts on.
 */
export default function SignoffPanel({ d }: { d: ReportDetail }) {
  const { t } = useTranslation()
  const f = useFmt()
  const r = d.report
  const [dialog, setDialog] = useState<SignoffDialog | null>(null)
  const nameOf = (id: string) =>
    d.sections.find((s) => s.ownerId === id)?.ownerName ??
    r.signatories.find((s) => s.id === id)?.name ??
    d.gates.requiredReaders.find((p) => p.id === id)?.name ??
    (id === r.ownerId ? (r.ownerName ?? id) : id)
  const open = d.versions.find((v) => v.state === 'candidate' || v.state === 'locked') ?? null
  const published = d.versions.find((v) => v.state === 'published') ?? null
  const withdrawn = d.versions.filter((v) => v.state === 'withdrawn')

  return (
    <div className="space-y-6">
      {(r.state === 'drafting' || r.state === 'in_review') && (
        <ReadThroughStep d={d} onDialog={setDialog} nameOf={nameOf} />
      )}
      {open && <VersionCard d={d} v={open} onDialog={setDialog} nameOf={nameOf} />}
      {published && d.artifact && <PublishedCard v={published} artifact={d.artifact} />}

      {withdrawn.length > 0 && (
        <section aria-labelledby="wd-h">
          <h3 id="wd-h" className="mb-2 text-caption font-medium text-[var(--text-secondary)]">
            {t('reports.signoff.withdrawnTitle')}
          </h3>
          <ul className="space-y-2">
            {withdrawn.map((v) => (
              <li key={v.id} className="flex items-start gap-2 text-caption text-[var(--text-tertiary)]">
                <XCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                <span>
                  {t('reports.signoff.withdrawnRow', {
                    label: v.candidateLabel,
                    date: f.dateTime(v.withdrawnAt ?? v.frozenAt),
                    reason: v.withdrawReason ?? '—',
                    count: v.signatures.length,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <SignoffDialogs d={d} open={open} dialog={dialog} onClose={() => setDialog(null)} nameOf={nameOf} />
    </div>
  )
}
