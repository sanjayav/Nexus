import { useTranslation } from 'react-i18next'
import { BookOpen, Check, Download, Gavel, Globe, Lock, PenLine, Undo2 } from 'lucide-react'
import { Avatar, Button, ButtonLink, HashValue, Meter, notify, StatusPill } from '../../../../ui'
import { useFmt } from '../../../../lib/fmt'
import { reportsApi, type ReportDetail, type VersionDto } from '../../api'
import { errorMessage } from '../../present'
import GateList from './GateList'
import type { SignoffDialog } from './SignoffDialogs'

/**
 * The frozen candidate (or locked version) as a sealed object: its label,
 * the content hash every signature binds to, "n of m signed" with each
 * signatory, the board resolution, and the next step for this person.
 */
export default function VersionCard({
  d,
  v,
  onDialog,
  nameOf,
}: {
  d: ReportDetail
  v: VersionDto
  onDialog: (k: SignoffDialog) => void
  nameOf: (id: string) => string
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const r = d.report
  const candidate = v.state === 'candidate'
  const signed = r.signatories.filter((s) => v.signatures.some((x) => x.signerId === s.id && !x.voided)).length
  const mine = v.signatures.find((s) => s.signerId === d.me.id && !s.voided)
  // One primary action: the step this person can take now (sign, then lock, then record the resolution).
  const canSignNow = candidate && d.me.isSignatory && !mine && d.gates.sign?.ok === true
  const canLockNow = candidate && d.me.canManage && d.gates.lock?.ok === true
  const lead = canSignNow ? 'sign' : canLockNow ? 'lock' : !v.board ? 'resolution' : null
  const download = () =>
    void reportsApi
      .downloadVersionPdf(r.id, v.id)
      .catch((e: unknown) => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))

  return (
    <section
      aria-labelledby="ver-h"
      className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-secondary)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--bg-primary)]">
            <Lock className="h-3.5 w-3.5" aria-hidden />
          </span>
          <h3 id="ver-h" className="truncate text-small font-semibold text-[var(--text-primary)]">
            {t('reports.signoff.versionTitle', { label: v.label })}
          </h3>
        </div>
        <StatusPill size="sm" tone={candidate ? 'warning' : 'success'}>
          {t(`reports.versionState.${v.state}`)}
        </StatusPill>
      </div>

      <div className="space-y-5 bg-[var(--bg-primary)] px-4 py-4">
        <div className="space-y-2">
          <p className="text-caption text-[var(--text-tertiary)]">
            {t('reports.signoff.frozenMeta', { date: f.dateTime(v.frozenAt), name: v.frozenByName ?? '—' })}
          </p>
          <HashValue value={v.contentHash} caption={t('reports.signoff.contentHash')} testId="content-hash" />
          {d.gates.hashIntact === false && (
            <p role="alert" className="text-small text-[var(--status-danger)]">
              {t('reports.signoff.hashBroken')}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="xs" variant="secondary" icon={<Download className="h-3 w-3" />} onClick={download}>
              {t(candidate ? 'reports.signoff.downloadCandidate' : 'reports.signoff.downloadVersion', {
                label: v.label,
              })}
            </Button>
            <ButtonLink
              to={`/reports/${r.id}/read?version=${v.id}`}
              size="xs"
              variant="ghost"
              icon={<BookOpen className="h-3 w-3" />}
            >
              {t('reports.signoff.readCandidate')}
            </ButtonLink>
          </div>
        </div>

        <div className="space-y-3">
          <Meter
            value={r.signatories.length ? (signed / r.signatories.length) * 100 : 0}
            caption={t('reports.signoff.signatories')}
            valueText={t('reports.signoff.signedCount', { signed, total: r.signatories.length })}
            tone={signed === r.signatories.length && signed > 0 ? 'success' : 'brand'}
          />
          <ul className="space-y-2">
            {r.signatories.map((sig) => {
              const s = v.signatures.find((x) => x.signerId === sig.id && !x.voided)
              return (
                <li key={sig.id} className="flex items-center gap-2 text-small" data-testid="signatory">
                  <Avatar name={sig.name ?? sig.id} size="xs" />
                  <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">{sig.name ?? sig.id}</span>
                  {s ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap text-caption text-[var(--status-success)]">
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      {t('reports.signoff.signedAt', { date: f.date(s.signedAt) })}
                    </span>
                  ) : (
                    <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
                      {t('reports.signoff.awaiting')}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5">
          <Gavel className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          <div className="min-w-0 text-small">
            <div className="font-medium text-[var(--text-primary)]">{t('reports.signoff.board')}</div>
            {v.board ? (
              <p className="text-[var(--text-secondary)]">
                {t('reports.signoff.boardRecorded', { no: v.board.resolutionNo, date: f.date(v.board.meetingDate) })}
                {v.board.session ? ` · ${v.board.session}` : ''}
              </p>
            ) : (
              <p className="text-[var(--text-tertiary)]">{t('reports.signoff.boardMissing')}</p>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {candidate && d.me.isSignatory && !mine && (
              <Button
                variant={lead === 'sign' ? 'primary' : 'secondary'}
                icon={<PenLine className="h-4 w-4" />}
                disabled={!d.gates.sign?.ok}
                onClick={() => onDialog('sign')}
              >
                {t('reports.signoff.sign')}
              </Button>
            )}
            {candidate && d.me.canManage && (
              <Button
                variant={lead === 'lock' ? 'primary' : 'secondary'}
                icon={<Lock className="h-4 w-4" />}
                disabled={!d.gates.lock?.ok}
                onClick={() => onDialog('lock')}
              >
                {t('reports.signoff.lock')}
              </Button>
            )}
            {candidate && (d.me.canManage || d.me.isSignatory) && !v.board && (
              <Button
                variant={lead === 'resolution' ? 'primary' : 'secondary'}
                icon={<Gavel className="h-4 w-4" />}
                onClick={() => onDialog('resolution')}
              >
                {t('reports.signoff.recordBoard')}
              </Button>
            )}
            {v.state === 'locked' && d.me.canPublish && (
              <Button
                icon={<Globe className="h-4 w-4" />}
                disabled={!d.gates.publish?.ok}
                onClick={() => onDialog('publish')}
              >
                {t('reports.signoff.publish', { label: v.label })}
              </Button>
            )}
            {candidate && (d.me.canManage || d.me.isSignatory) && (
              <Button variant="ghost" icon={<Undo2 className="h-4 w-4" />} onClick={() => onDialog('withdraw')}>
                {d.me.canManage ? t('reports.signoff.withdraw') : t('reports.signoff.reject')}
              </Button>
            )}
          </div>
          {candidate && d.me.isSignatory && !mine && <GateList gate={d.gates.sign} nameOf={nameOf} />}
          {candidate && d.me.canManage && <GateList gate={d.gates.lock} nameOf={nameOf} />}
          {v.state === 'locked' && d.me.canPublish && <GateList gate={d.gates.publish} nameOf={nameOf} />}
        </div>
      </div>
    </section>
  )
}
