import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CornerDownLeft, PenLine, ShieldCheck } from 'lucide-react'
import { StatusPill, type PillTone } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { HomeChapter, HomeSignature } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'
import { firstOpen } from '../links'

const CHAPTER_TONE: Record<HomeChapter['status'], PillTone> = {
  not_started: 'neutral', drafting: 'warning', in_review: 'info', returned: 'danger', final: 'success',
}

/** Section author: my chapters (and chapters waiting for my review), returned first. */
export function ChaptersBlock({ chapters, can }: { chapters: HomeChapter[]; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const all = firstOpen(can, '/reports')
  return (
    <HomeCard id="home-chapters" title={t('home.chapters.title')} link={all ? { to: all, label: t('home.chapters.openReport') } : null}>
      {chapters.length === 0 ? (
        <CardEmpty title={t('home.chapters.emptyTitle')} body={t('home.chapters.emptyBody')} />
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {chapters.map(c => {
            // E3's builder opens a section with ?section=<id>.
            const to = firstOpen(can, `/reports/${encodeURIComponent(c.reportId)}?section=${encodeURIComponent(c.id)}`, all)
            return (
              <li key={c.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2" data-chapter={c.id}>
                <div className="flex-1 min-w-0">
                  <p className="type-small font-medium text-[var(--text-primary)] break-words">
                    <span className="tabular-nums text-[var(--text-tertiary)] mr-1.5">{c.number}</span>{c.title}
                  </p>
                  <p className="type-caption text-[var(--text-tertiary)] flex flex-wrap gap-x-2">
                    <span>{c.role === 'reviewer' ? t('home.chapters.toReview') : t('home.chapters.mine')}</span>
                    <span className={c.overdue ? 'text-[var(--status-danger)] font-medium' : undefined}>
                      {c.dueDate ? t('home.mine.due', { date: f.date(c.dueDate, { style: 'short' }) }) : t('home.mine.noDue')}
                    </span>
                    {c.stale && (
                      <span className="inline-flex items-center gap-1 text-[var(--status-warning)] font-medium">
                        <AlertTriangle className="w-3 h-3" aria-hidden />{t('home.chapters.stale')}
                      </span>
                    )}
                  </p>
                  {c.returnNote && (
                    <p className="mt-1.5 type-small text-[var(--text-secondary)] rounded-[var(--radius-sm)] bg-[var(--status-danger-soft)] px-2.5 py-1.5 flex gap-1.5">
                      <CornerDownLeft className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
                      <span className="break-words">{c.returnNote}</span>
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <StatusPill tone={CHAPTER_TONE[c.status]} size="sm">{t(`home.chapters.status.${c.status}`)}</StatusPill>
                  {to && (
                    <Link to={to} className="btn-secondary h-9 px-3 text-[13px] whitespace-nowrap">
                      <PenLine className="w-3.5 h-3.5" aria-hidden />
                      {c.role === 'reviewer' ? t('home.chapters.review') : t('home.chapters.write')}
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </HomeCard>
  )
}

/**
 * Board signatory: "awaiting my signature". When something needs signing it is
 * the first and only call to action (the Square "1 outstanding task" pattern).
 */
export function SignaturesBlock({ signatures, can }: { signatures: HomeSignature[]; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const waiting = signatures.filter(s => !s.signedByMe)
  return (
    <HomeCard id="home-signatures" tone={waiting.length > 0 ? 'brand' : undefined} title={t('home.signatures.title')}>
      {signatures.length === 0 ? (
        <CardEmpty title={t('home.signatures.emptyTitle')} body={t('home.signatures.emptyBody')} />
      ) : (
        <ul className="space-y-3">
          {signatures.map(s => {
            // E3's builder sign-off panel: read the frozen candidate, then sign its hash.
            const to = firstOpen(can, `/reports/${encodeURIComponent(s.reportId)}?panel=signoff`, '/reports')
            return (
              <li key={s.versionId} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3" data-signature={s.versionId}>
                <p className="type-small font-semibold text-[var(--text-primary)] break-words">{t('home.signatures.version', { report: s.reportTitle, version: s.versionLabel })}</p>
                <p className="type-caption text-[var(--text-tertiary)] mt-0.5">
                  {t('home.signatures.frozen', { date: f.date(s.frozenAt) })} · {t('home.signatures.progress', { signed: s.signed, required: s.required })}
                </p>
                <p className="type-caption text-[var(--text-tertiary)] mt-0.5 font-mono break-all">{t('home.signatures.hash', { hash: s.contentHash.replace(/^sha256:/, '').slice(0, 16) })}</p>
                <div className="mt-2.5 flex items-center gap-2">
                  {s.signedByMe ? (
                    <StatusPill tone="success" size="sm" icon={<ShieldCheck className="w-3 h-3" aria-hidden />}>{t('home.signatures.signedByMe')}</StatusPill>
                  ) : to ? (
                    <Link to={to} className="btn-primary h-10 px-4 text-[14px]">{t('home.signatures.sign')}</Link>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </HomeCard>
  )
}
