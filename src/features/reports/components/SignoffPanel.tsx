import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookOpenCheck, CheckCircle2, Circle, Download, Gavel, Globe, Lock, PenLine, Snowflake, Undo2, XCircle } from 'lucide-react'
import Button from '../../../ui/Button'
import { ConfirmSheet, StatusPill, notify } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { reportsApi, type ReportDetail, type VersionDto } from '../api'
import { errorMessage, gateMessage } from '../present'

/**
 * 签批: read-through receipts → freeze into a hashed candidate → each
 * designated signatory signs THAT hash → board resolution → lock → publish.
 * Every dialog names the version and the hash it acts on.
 */
export default function SignoffPanel({ d, onChanged }: { d: ReportDetail; onChanged: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const r = d.report
  const nameOf = (id: string) => d.sections.find(s => s.ownerId === id)?.ownerName ?? d.report.signatories.find(s => s.id === id)?.name ?? (id === r.ownerId ? r.ownerName ?? id : id)
  const open = d.versions.find(v => v.state === 'candidate' || v.state === 'locked') ?? null
  const published = d.versions.find(v => v.state === 'published') ?? null
  const withdrawn = d.versions.filter(v => v.state === 'withdrawn')
  const [dialog, setDialog] = useState<null | 'freeze' | 'sign' | 'withdraw' | 'resolution' | 'lock' | 'publish' | 'readThrough'>(null)
  const [text, setText] = useState('')
  const [meetingDate, setMeetingDate] = useState(d.gates.today)
  const [resolutionNo, setResolutionNo] = useState('')
  const [session, setSession] = useState('')
  const [ack, setAck] = useState(false)

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn() } catch (e) { throw new Error(errorMessage(e, t, nameOf)) }
    notify.success(done)
    onChanged()
  }
  const openDialog = (k: typeof dialog) => { setText(''); setAck(false); setDialog(k) }
  const blockers = (g: ReportDetail['gates']['freeze'] | null) => (g && !g.ok ? g.failures : [])
  const Blockers = ({ g }: { g: ReportDetail['gates']['freeze'] | null }) => blockers(g).length === 0 ? null : (
    <ul className="text-small text-[var(--status-warning)] space-y-1 mt-2" data-testid="gate-blockers">
      {blockers(g).map((x, i) => <li key={i}>{gateMessage(x, t, nameOf)}</li>)}
    </ul>
  )
  const mySig = open?.signatures.find(s => s.signerId === d.me.id && !s.voided)
  const hashBox = (v: VersionDto) => (
    <code className="block font-mono text-caption break-all text-[var(--text-secondary)] bg-[var(--bg-secondary)] px-2.5 py-2 rounded-[var(--radius-md)]" data-testid="content-hash">{v.contentHash}</code>
  )

  return (
    <div className="space-y-6">
      {/* Read-through */}
      {(r.state === 'drafting' || r.state === 'in_review') && (
        <section aria-labelledby="rt-h">
          <h3 id="rt-h" className="text-small font-semibold text-[var(--text-primary)] flex items-center gap-1.5"><BookOpenCheck className="w-4 h-4" aria-hidden />{t('reports.signoff.readThroughTitle')}</h3>
          <p className="text-caption text-[var(--text-tertiary)] mt-0.5">{t('reports.signoff.readThroughBody')}</p>
          <ul className="mt-2 space-y-1">
            {d.gates.requiredReaders.map(p => (
              <li key={p.id} className="flex items-center gap-1.5 text-small">
                {p.read ? <CheckCircle2 className="w-4 h-4 text-[var(--status-success)]" aria-label={t('reports.signoff.read')} /> : <Circle className="w-4 h-4 text-[var(--text-tertiary)]" aria-label={t('reports.signoff.notRead')} />}
                {p.name ?? p.id}
              </li>
            ))}
          </ul>
          <Link to={`/reports/${r.id}/read`} className="inline-flex mt-2 h-8 px-3 items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] text-small font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
            {d.gates.iHaveRead ? t('reports.signoff.reread') : t('reports.signoff.openReader')}
          </Link>
          {d.me.canManage && r.state === 'drafting' && (
            <div className="mt-3">
              <Button size="sm" variant="primary" disabled={!d.gates.readThrough.ok} onClick={() => openDialog('readThrough')}>{t('reports.signoff.startReadThrough')}</Button>
              <Blockers g={d.gates.readThrough} />
            </div>
          )}
          {d.me.canManage && r.state === 'in_review' && (
            <div className="mt-3">
              <Button variant="brand" icon={<Snowflake className="w-4 h-4" />} disabled={!d.gates.freeze.ok} onClick={() => openDialog('freeze')}>{t('reports.signoff.freeze')}</Button>
              <Blockers g={d.gates.freeze} />
            </div>
          )}
        </section>
      )}

      {/* Open candidate / locked version */}
      {open && (
        <section aria-labelledby="ver-h" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 id="ver-h" className="text-small font-semibold text-[var(--text-primary)]">{t('reports.signoff.versionTitle', { label: open.label })}</h3>
            <StatusPill size="sm" tone={open.state === 'locked' ? 'success' : 'warning'}>{t(`reports.versionState.${open.state}`)}</StatusPill>
          </div>
          <p className="text-caption text-[var(--text-tertiary)]">{t('reports.signoff.frozenMeta', { date: f.dateTime(open.frozenAt), name: open.frozenByName ?? '—' })}</p>
          {hashBox(open)}
          {d.gates.hashIntact === false && <p role="alert" className="text-small text-[var(--status-danger)]">{t('reports.signoff.hashBroken')}</p>}
          <Button size="sm" variant="secondary" icon={<Download className="w-3.5 h-3.5" />} onClick={() => void reportsApi.downloadVersionPdf(r.id, open.id).catch(e => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))}>
            {t('reports.signoff.downloadCandidate', { label: open.candidateLabel })}
          </Button>
          <Link to={`/reports/${r.id}/read?version=${open.id}`} className="ml-2 text-small font-semibold text-[var(--color-brand-strong)] hover:underline">{t('reports.signoff.readCandidate')}</Link>

          <div>
            <h4 className="text-caption font-semibold text-[var(--text-secondary)] mb-1">{t('reports.signoff.signatories')}</h4>
            <ul className="space-y-1">
              {r.signatories.map(sig => {
                const s = open.signatures.find(x => x.signerId === sig.id && !x.voided)
                return (
                  <li key={sig.id} className="flex items-center gap-1.5 text-small" data-testid="signatory">
                    {s ? <CheckCircle2 className="w-4 h-4 text-[var(--status-success)]" aria-hidden /> : <Circle className="w-4 h-4 text-[var(--text-tertiary)]" aria-hidden />}
                    <span>{sig.name ?? sig.id}</span>
                    <span className="text-caption text-[var(--text-tertiary)]">{s ? t('reports.signoff.signedAt', { date: f.dateTime(s.signedAt) }) : t('reports.signoff.awaiting')}</span>
                  </li>
                )
              })}
            </ul>
          </div>

          <div>
            <h4 className="text-caption font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1"><Gavel className="w-3.5 h-3.5" aria-hidden />{t('reports.signoff.board')}</h4>
            {open.board
              ? <p className="text-small">{t('reports.signoff.boardRecorded', { no: open.board.resolutionNo, date: f.date(open.board.meetingDate) })}{open.board.session ? ` · ${open.board.session}` : ''}</p>
              : <p className="text-small text-[var(--text-tertiary)]">{t('reports.signoff.boardMissing')}</p>}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {open.state === 'candidate' && d.me.isSignatory && !mySig && (
              <Button variant="brand" icon={<PenLine className="w-4 h-4" />} disabled={!d.gates.sign?.ok} onClick={() => openDialog('sign')}>{t('reports.signoff.sign')}</Button>
            )}
            {open.state === 'candidate' && (d.me.canManage || d.me.isSignatory) && !open.board && (
              <Button variant="secondary" icon={<Gavel className="w-4 h-4" />} onClick={() => openDialog('resolution')}>{t('reports.signoff.recordBoard')}</Button>
            )}
            {open.state === 'candidate' && d.me.canManage && (
              <Button variant="primary" icon={<Lock className="w-4 h-4" />} disabled={!d.gates.lock?.ok} onClick={() => openDialog('lock')}>{t('reports.signoff.lock')}</Button>
            )}
            {open.state === 'locked' && d.me.canPublish && (
              <Button variant="brand" icon={<Globe className="w-4 h-4" />} disabled={!d.gates.publish?.ok} onClick={() => openDialog('publish')}>{t('reports.signoff.publish', { label: open.label })}</Button>
            )}
            {open.state === 'candidate' && (d.me.canManage || d.me.isSignatory) && (
              <Button variant="ghost" icon={<Undo2 className="w-4 h-4" />} onClick={() => openDialog('withdraw')}>{d.me.canManage ? t('reports.signoff.withdraw') : t('reports.signoff.reject')}</Button>
            )}
          </div>
          {open.state === 'candidate' && d.me.isSignatory && !mySig && <Blockers g={d.gates.sign} />}
          {open.state === 'candidate' && d.me.canManage && <Blockers g={d.gates.lock} />}
          {open.state === 'locked' && d.me.canPublish && <Blockers g={d.gates.publish} />}
        </section>
      )}

      {published && d.artifact && (
        <section aria-labelledby="pub-h" className="space-y-2">
          <h3 id="pub-h" className="text-small font-semibold text-[var(--text-primary)] flex items-center gap-1.5"><Globe className="w-4 h-4" aria-hidden />{t('reports.signoff.publishedTitle', { label: published.label })}</h3>
          <p className="text-caption text-[var(--text-tertiary)]">{t('reports.signoff.publishedMeta', { date: f.dateTime(d.artifact.publishedAt) })}</p>
          {hashBox(published)}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={<Download className="w-3.5 h-3.5" />} onClick={() => void reportsApi.downloadArtifactPdf(d.artifact!.id).catch(e => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))}>
              {t('reports.signoff.downloadPdf')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void reportsApi.downloadArtifactDocx(d.artifact!.id).catch(e => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))}>
              {t('reports.files.word')}
            </Button>
            <a href={`/verify/${d.artifact.verificationToken}`} target="_blank" rel="noreferrer" className="h-8 px-3 inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] text-small font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
              {t('reports.signoff.verify')}
            </a>
          </div>
        </section>
      )}

      {withdrawn.length > 0 && (
        <section aria-labelledby="wd-h">
          <h3 id="wd-h" className="text-caption font-semibold text-[var(--text-secondary)] mb-1">{t('reports.signoff.withdrawnTitle')}</h3>
          <ul className="space-y-1.5">
            {withdrawn.map(v => (
              <li key={v.id} className="text-caption text-[var(--text-tertiary)] flex items-start gap-1.5">
                <XCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-hidden />
                <span>{t('reports.signoff.withdrawnRow', { label: v.candidateLabel, date: f.dateTime(v.withdrawnAt ?? v.frozenAt), reason: v.withdrawReason ?? '—', count: v.signatures.length })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Dialogs — each one names the version and the hash. */}
      <ConfirmSheet
        open={dialog === 'readThrough'}
        onOpenChange={o => { if (!o) setDialog(null) }}
        title={t('reports.signoff.startReadThroughTitle', { title: r.title })}
        description={t('reports.signoff.startReadThroughBody')}
        confirmLabel={t('reports.signoff.startReadThrough')}
        onConfirm={() => act(() => reportsApi.startReadThrough(r.id), t('reports.signoff.readThroughStarted'))}
      />
      <ConfirmSheet
        open={dialog === 'freeze'}
        onOpenChange={o => { if (!o) setDialog(null) }}
        title={t('reports.signoff.freezeTitle', { title: r.title })}
        description={t('reports.signoff.freezeBody')}
        confirmLabel={t('reports.signoff.freeze')}
        onConfirm={() => act(() => reportsApi.freeze(r.id), t('reports.signoff.frozen'))}
      />
      {open && (
        <>
          <ConfirmSheet
            open={dialog === 'sign'}
            onOpenChange={o => { if (!o) setDialog(null) }}
            size="lg"
            title={t('reports.signoff.signTitle', { title: r.title, label: open.label })}
            description={t('reports.signoff.signBody', { hash: open.contentHash.slice(0, 12) })}
            confirmLabel={t('reports.signoff.signConfirm', { label: open.label })}
            onConfirm={() => {
              if (!ack) throw new Error(t('reports.signoff.ackRequired'))
              return act(() => reportsApi.sign(r.id, open.id, open.contentHash, text), t('reports.signoff.signed'))
            }}
          >
            <div className="space-y-3">
              {hashBox(open)}
              <label className="flex items-start gap-2 type-small text-[var(--text-primary)]">
                <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} className="mt-1" />
                {t('reports.signoff.signAck', { label: open.label })}
              </label>
              <label className="block">
                <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.signoff.comment')}</span>
                <textarea value={text} onChange={e => setText(e.target.value)} rows={2} className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
              </label>
            </div>
          </ConfirmSheet>
          <ConfirmSheet
            open={dialog === 'resolution'}
            onOpenChange={o => { if (!o) setDialog(null) }}
            title={t('reports.signoff.boardTitle', { label: open.label })}
            description={t('reports.signoff.boardBody')}
            confirmLabel={t('reports.signoff.recordBoard')}
            onConfirm={() => act(() => reportsApi.recordResolution({ id: r.id, version_id: open.id, meeting_date: meetingDate, resolution_no: resolutionNo, session: session || null }), t('reports.signoff.boardSaved'))}
          >
            <div className="space-y-3">
              <label className="block">
                <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.signoff.meetingDate')}</span>
                <input type="date" value={meetingDate} max={d.gates.today} onChange={e => setMeetingDate(e.target.value)} name="meeting-date" className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
              </label>
              <label className="block">
                <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.signoff.resolutionNo')}</span>
                <input value={resolutionNo} onChange={e => setResolutionNo(e.target.value)} name="resolution-no" placeholder={t('reports.signoff.resolutionPlaceholder')} className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
              </label>
              <label className="block">
                <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.signoff.session')}</span>
                <input value={session} onChange={e => setSession(e.target.value)} placeholder={t('reports.signoff.sessionPlaceholder')} className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
              </label>
            </div>
          </ConfirmSheet>
          <ConfirmSheet
            open={dialog === 'lock'}
            onOpenChange={o => { if (!o) setDialog(null) }}
            title={t('reports.signoff.lockTitle', { label: open.candidateLabel })}
            description={t('reports.signoff.lockBody', { label: open.candidateLabel, final: open.candidateLabel.replace(/-rc\d+$/, ''), hash: open.contentHash.slice(0, 12) })}
            confirmLabel={t('reports.signoff.lock')}
            onConfirm={() => act(() => reportsApi.lock(r.id), t('reports.signoff.locked'))}
          />
          <ConfirmSheet
            open={dialog === 'publish'}
            onOpenChange={o => { if (!o) setDialog(null) }}
            size="lg"
            title={t('reports.signoff.publishTitle', { title: r.title, label: open.label })}
            description={t('reports.signoff.publishBody', { hash: open.contentHash.slice(0, 12) })}
            confirmLabel={t('reports.signoff.publish', { label: open.label })}
            onConfirm={() => {
              if (!ack) throw new Error(t('reports.signoff.ackRequired'))
              return act(() => reportsApi.publish(r.id), t('reports.signoff.published'))
            }}
          >
            <label className="flex items-start gap-2 type-small text-[var(--text-primary)]">
              <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} className="mt-1" />
              {t('reports.signoff.publishAck')}
            </label>
          </ConfirmSheet>
          <ConfirmSheet
            open={dialog === 'withdraw'}
            onOpenChange={o => { if (!o) setDialog(null) }}
            tone="destructive"
            title={t('reports.signoff.withdrawTitle', { label: open.label })}
            description={t('reports.signoff.withdrawBody')}
            confirmLabel={d.me.canManage ? t('reports.signoff.withdraw') : t('reports.signoff.reject')}
            onConfirm={() => {
              if (text.trim().length < 2) throw new Error(t('reports.section.noteRequired'))
              return act(() => reportsApi.withdraw(r.id, text), t('reports.signoff.withdrawn'))
            }}
          >
            <label className="block">
              <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.signoff.reason')}</span>
              <textarea value={text} onChange={e => setText(e.target.value)} rows={3} className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
            </label>
          </ConfirmSheet>
        </>
      )}
    </div>
  )
}
