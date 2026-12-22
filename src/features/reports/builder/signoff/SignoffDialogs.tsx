import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmSheet, HashValue, Input, notify, Textarea } from '../../../../ui'
import type { ReportDetail, VersionDto } from '../../api'
import { useLifecycleMutations } from '../../queries'
import { readableError } from '../../present'

export type SignoffDialog = 'readThrough' | 'freeze' | 'sign' | 'resolution' | 'lock' | 'publish' | 'withdraw'

/** A checkbox the signer must tick; the dialog refuses until it is ticked. */
function Ack({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: string }) {
  return (
    <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2.5 text-small text-[var(--text-primary)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--text-primary)]"
      />
      <span>{children}</span>
    </label>
  )
}

/**
 * The confirmation for every lifecycle step. Each one names the version and
 * the content hash it acts on; the server re-checks every gate.
 */
export default function SignoffDialogs({
  d,
  open,
  dialog,
  onClose,
  nameOf,
}: {
  d: ReportDetail
  /** The open candidate or locked version (sign, board, lock, publish, withdraw act on it). */
  open: VersionDto | null
  dialog: SignoffDialog | null
  onClose: () => void
  nameOf: (id: string) => string
}) {
  const { t } = useTranslation()
  const r = d.report
  const m = useLifecycleMutations(r.id)
  const [text, setText] = useState('')
  const [ack, setAck] = useState(false)
  const [meetingDate, setMeetingDate] = useState(d.gates.today)
  const [resolutionNo, setResolutionNo] = useState('')
  const [session, setSession] = useState('')
  useEffect(() => {
    if (dialog) {
      setText('')
      setAck(false)
    }
  }, [dialog])

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn()
    } catch (e) {
      throw readableError(e, t, nameOf)
    }
    notify.success(done)
  }
  const sheet = (k: SignoffDialog) => ({
    open: dialog === k,
    onOpenChange: (o: boolean) => {
      if (!o) onClose()
    },
  })

  return (
    <>
      <ConfirmSheet
        {...sheet('readThrough')}
        title={t('reports.signoff.startReadThroughTitle', { title: r.title })}
        description={t('reports.signoff.startReadThroughBody')}
        confirmLabel={t('reports.signoff.startReadThrough')}
        onConfirm={() => act(() => m.startReadThrough.mutateAsync(), t('reports.signoff.readThroughStarted'))}
      />
      <ConfirmSheet
        {...sheet('freeze')}
        title={t('reports.signoff.freezeTitle', { title: r.title })}
        description={t('reports.signoff.freezeBody')}
        confirmLabel={t('reports.signoff.freeze')}
        onConfirm={() => act(() => m.freeze.mutateAsync(), t('reports.signoff.frozen'))}
      />
      {open && (
        <>
          <ConfirmSheet
            {...sheet('sign')}
            size="lg"
            title={t('reports.signoff.signTitle', { title: r.title, label: open.label })}
            description={t('reports.signoff.signBody', { hash: open.contentHash.slice(0, 12) })}
            confirmLabel={t('reports.signoff.signConfirm', { label: open.label })}
            onConfirm={() => {
              if (!ack) throw new Error(t('reports.signoff.ackRequired'))
              return act(
                () => m.sign.mutateAsync({ versionId: open.id, contentHash: open.contentHash, comment: text }),
                t('reports.signoff.signed'),
              )
            }}
          >
            <div className="space-y-4">
              <HashValue value={open.contentHash} caption={t('reports.signoff.contentHash')} />
              <Ack checked={ack} onChange={setAck}>
                {t('reports.signoff.signAck', { label: open.label })}
              </Ack>
              <Textarea
                label={t('reports.signoff.comment')}
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={2}
              />
            </div>
          </ConfirmSheet>
          <ConfirmSheet
            {...sheet('resolution')}
            title={t('reports.signoff.boardTitle', { label: open.label })}
            description={t('reports.signoff.boardBody')}
            confirmLabel={t('reports.signoff.recordBoard')}
            onConfirm={() =>
              act(
                () =>
                  m.recordResolution.mutateAsync({
                    versionId: open.id,
                    meetingDate,
                    resolutionNo,
                    session: session || null,
                  }),
                t('reports.signoff.boardSaved'),
              )
            }
          >
            <div className="space-y-4">
              <Input
                label={t('reports.signoff.meetingDate')}
                type="date"
                value={meetingDate}
                max={d.gates.today}
                onChange={(e) => setMeetingDate(e.target.value)}
                name="meeting-date"
              />
              <Input
                label={t('reports.signoff.resolutionNo')}
                value={resolutionNo}
                onChange={(e) => setResolutionNo(e.target.value)}
                name="resolution-no"
                placeholder={t('reports.signoff.resolutionPlaceholder')}
              />
              <Input
                label={t('reports.signoff.session')}
                value={session}
                onChange={(e) => setSession(e.target.value)}
                placeholder={t('reports.signoff.sessionPlaceholder')}
              />
            </div>
          </ConfirmSheet>
          <ConfirmSheet
            {...sheet('lock')}
            title={t('reports.signoff.lockTitle', { label: open.candidateLabel })}
            description={t('reports.signoff.lockBody', {
              label: open.candidateLabel,
              final: open.candidateLabel.replace(/-rc\d+$/, ''),
              hash: open.contentHash.slice(0, 12),
            })}
            confirmLabel={t('reports.signoff.lock')}
            onConfirm={() => act(() => m.lock.mutateAsync(), t('reports.signoff.locked'))}
          />
          <ConfirmSheet
            {...sheet('publish')}
            size="lg"
            title={t('reports.signoff.publishTitle', { title: r.title, label: open.label })}
            description={t('reports.signoff.publishBody', { hash: open.contentHash.slice(0, 12) })}
            confirmLabel={t('reports.signoff.publish', { label: open.label })}
            onConfirm={() => {
              if (!ack) throw new Error(t('reports.signoff.ackRequired'))
              return act(() => m.publish.mutateAsync(), t('reports.signoff.published'))
            }}
          >
            <Ack checked={ack} onChange={setAck}>
              {t('reports.signoff.publishAck')}
            </Ack>
          </ConfirmSheet>
          <ConfirmSheet
            {...sheet('withdraw')}
            tone="destructive"
            title={t('reports.signoff.withdrawTitle', { label: open.label })}
            description={t('reports.signoff.withdrawBody')}
            confirmLabel={d.me.canManage ? t('reports.signoff.withdraw') : t('reports.signoff.reject')}
            onConfirm={() => {
              if (text.trim().length < 2) throw new Error(t('reports.section.noteRequired'))
              return act(() => m.withdraw.mutateAsync(text), t('reports.signoff.withdrawn'))
            }}
          >
            <Textarea
              label={t('reports.signoff.reason')}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              required
            />
          </ConfirmSheet>
        </>
      )}
    </>
  )
}
