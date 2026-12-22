import { useTranslation } from 'react-i18next'
import { BookOpenCheck, Check, Snowflake } from 'lucide-react'
import { Avatar, Button, ButtonLink, Meter } from '../../../../ui'
import type { ReportDetail } from '../../api'
import GateList from './GateList'
import type { SignoffDialog } from './SignoffDialogs'

/**
 * Before the freeze: everyone who must read the full text has a receipt
 * bound to the current reading hash, then the owner starts the read-through
 * and freezes the candidate.
 */
export default function ReadThroughStep({
  d,
  onDialog,
  nameOf,
}: {
  d: ReportDetail
  onDialog: (k: SignoffDialog) => void
  nameOf: (id: string) => string
}) {
  const { t } = useTranslation()
  const r = d.report
  const readers = d.gates.requiredReaders
  const done = readers.filter((p) => p.read).length

  return (
    <section aria-labelledby="rt-h" className="space-y-4">
      <div>
        <h3 id="rt-h" className="flex items-center gap-1.5 text-small font-medium text-[var(--text-primary)]">
          <BookOpenCheck className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
          {t('reports.signoff.readThroughTitle')}
        </h3>
        <p className="mt-1 text-caption text-[var(--text-tertiary)]">{t('reports.signoff.readThroughBody')}</p>
      </div>
      <Meter
        value={readers.length ? (done / readers.length) * 100 : 0}
        caption={t('reports.signoff.readersCaption')}
        valueText={t('reports.signoff.readersCount', { done, total: readers.length })}
        tone={done === readers.length && readers.length > 0 ? 'success' : 'brand'}
      />
      <ul className="space-y-2">
        {readers.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-small">
            <Avatar name={p.name ?? p.id} size="xs" />
            <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">{p.name ?? p.id}</span>
            {p.read ? (
              <span className="inline-flex items-center gap-1 text-caption text-[var(--status-success)]">
                <Check className="h-3.5 w-3.5" aria-hidden />
                {t('reports.signoff.read')}
              </span>
            ) : (
              <span className="text-caption text-[var(--text-tertiary)]">{t('reports.signoff.notRead')}</span>
            )}
          </li>
        ))}
      </ul>
      <ButtonLink to={`/reports/${r.id}/read`} size="sm" icon={<BookOpenCheck className="h-3.5 w-3.5" />}>
        {d.gates.iHaveRead ? t('reports.signoff.reread') : t('reports.signoff.openReader')}
      </ButtonLink>

      {d.me.canManage && r.state === 'drafting' && (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <Button size="sm" disabled={!d.gates.readThrough.ok} onClick={() => onDialog('readThrough')}>
            {t('reports.signoff.startReadThrough')}
          </Button>
          <GateList gate={d.gates.readThrough} nameOf={nameOf} />
        </div>
      )}
      {d.me.canManage && r.state === 'in_review' && (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <p className="text-caption text-[var(--text-tertiary)]">{t('reports.signoff.freezeHint')}</p>
          <Button
            icon={<Snowflake className="h-4 w-4" />}
            disabled={!d.gates.freeze.ok}
            onClick={() => onDialog('freeze')}
          >
            {t('reports.signoff.freeze')}
          </Button>
          <GateList gate={d.gates.freeze} nameOf={nameOf} />
        </div>
      )}
    </section>
  )
}
