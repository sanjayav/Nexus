/**
 * Assurance requests for a reporting period: request an engagement, share the
 * one-time auditor upload link (/assure/:token), rotate or withdraw it.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { periodDisplayLabel } from '../../../lib/periodLabel'
import { Copy, MoreHorizontal, RotateCw, X } from 'lucide-react'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useFmt } from '../../../lib/fmt'
import {
  Avatar,
  Badge,
  Button,
  ConfirmSheet,
  HashValue,
  IconButton,
  Input,
  Menu,
  notify,
  SegmentedControl,
  StatusPill,
  Textarea,
  useConfirm,
} from '../../../ui'
import type { AssuranceRequest } from '../../../lib/api/assurance'
import { useAssuranceMutations } from '../queries'
import { errorMessage, readableError } from '../present'

const TONE: Record<AssuranceRequest['status'], 'success' | 'warning' | 'neutral' | 'danger'> = {
  signed: 'success',
  pending: 'warning',
  withdrawn: 'neutral',
  rejected: 'danger',
}

export function AssuranceRow({ req }: { req: AssuranceRequest }) {
  const { t } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const m = useAssuranceMutations()
  const [link, setLink] = useState<string | null>(null)
  const busy = m.link.isPending || m.withdraw.isPending

  const showLink = async (rotate: boolean) => {
    if (
      rotate &&
      !(await confirm({
        title: t('publishing.assuranceRow.confirmRotateTitle'),
        description: t('publishing.assuranceRow.confirmRotate'),
        confirmLabel: t('publishing.assuranceRow.rotate'),
        tone: 'destructive',
      }))
    )
      return
    try {
      const { upload_token } = await m.link.mutateAsync({ id: req.id, rotate })
      const url = `${window.location.origin}/assure/${upload_token}`
      setLink(url)
      try {
        await navigator.clipboard.writeText(url)
        notify.success(t(rotate ? 'publishing.assuranceRow.rotatedCopied' : 'publishing.assuranceRow.copied'))
      } catch {
        notify.info(t('publishing.assuranceRow.copyManually'))
      }
    } catch (e) {
      notify.error(t('publishing.errors.unableToGetLink'), { description: errorMessage(e, t) })
    }
  }

  const withdraw = async () => {
    if (
      !(await confirm({
        title: t('publishing.assuranceRow.confirmWithdraw'),
        description: t('publishing.assuranceRow.confirmWithdrawBody'),
        confirmLabel: t('publishing.assuranceRow.withdraw'),
        tone: 'destructive',
      }))
    )
      return
    try {
      await m.withdraw.mutateAsync(req.id)
      notify.success(t('publishing.assuranceRow.withdrawn'))
    } catch (e) {
      notify.error(t('publishing.errors.failed'), { description: errorMessage(e, t) })
    }
  }

  const who = req.auditor_firm ?? req.auditor_name ?? req.auditor_email
  return (
    <li className="px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={who} size="md" shape="square" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-medium text-[var(--text-primary)]">{who}</span>
              <StatusPill tone={TONE[req.status]} size="sm" dot={req.status === 'pending'}>
                {t(`publishing.assuranceRow.status.${req.status}`, { defaultValue: req.status })}
              </StatusPill>
              {req.opinion_type && (
                <Badge variant="outline" size="sm">
                  {req.opinion_type === 'reasonable'
                    ? t('publishing.assuranceRow.reasonable')
                    : t('publishing.assuranceRow.limited')}
                </Badge>
              )}
            </div>
            <div className="mt-0.5 text-caption text-[var(--text-tertiary)]">
              {t('publishing.assuranceRow.requested', { email: req.auditor_email, date: f.date(req.requested_at) })}
              {req.signed_at &&
                t('publishing.assuranceRow.signedBy', { date: f.date(req.signed_at), name: req.signed_by })}
            </div>
            {req.notes && <p className="mt-2 max-w-[70ch] text-small text-[var(--text-secondary)]">{req.notes}</p>}
            {req.statement_sha256 && (
              <div className="mt-2 font-mono text-caption text-[var(--text-tertiary)]">
                {t('publishing.assuranceRow.statementHash', { hash: req.statement_sha256.slice(0, 20) })}
              </div>
            )}
          </div>
        </div>
        {req.status === 'pending' && (
          <div className="flex flex-shrink-0 items-center gap-1">
            <Button
              size="sm"
              variant="secondary"
              icon={<Copy className="h-3.5 w-3.5" />}
              onClick={() => void showLink(false)}
              disabled={busy}
            >
              {t('publishing.assuranceRow.copyLink')}
            </Button>
            <Menu
              aria-label={t('publishing.assuranceRow.more')}
              trigger={(props) => (
                <IconButton
                  {...props}
                  label={t('publishing.assuranceRow.more')}
                  icon={<MoreHorizontal aria-hidden />}
                  disabled={busy}
                />
              )}
              items={[
                {
                  id: 'rotate',
                  label: t('publishing.assuranceRow.rotate'),
                  icon: <RotateCw className="h-4 w-4" />,
                  onSelect: () => void showLink(true),
                },
                {
                  id: 'withdraw',
                  label: t('publishing.assuranceRow.withdraw'),
                  icon: <X className="h-4 w-4" />,
                  danger: true,
                  onSelect: () => void withdraw(),
                },
              ]}
            />
          </div>
        )}
      </div>
      {link && (
        <div className="mt-3 sm:ml-11">
          <HashValue value={link} caption={t('publishing.assuranceRow.linkCopied')} />
          <p className="mt-1.5 text-caption text-[var(--text-tertiary)]">{t('publishing.assuranceRow.linkHelp')}</p>
        </div>
      )}
    </li>
  )
}

export function RequestAssuranceSheet({
  open,
  onOpenChange,
  period,
  onCreated,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  period: ReportingPeriod
  onCreated: () => void
}) {
  const { t, i18n } = useTranslation()
  const { request } = useAssuranceMutations()
  const [firm, setFirm] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [opinion, setOpinion] = useState<'limited' | 'reasonable'>('limited')
  const [isae, setIsae] = useState('ISAE 3000 (Revised)')
  const [notes, setNotes] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)

  useEffect(() => {
    if (open) setEmailError(null)
  }, [open])

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setEmailError(t('publishing.errors.auditorEmailRequired'))
      throw new Error(t('publishing.errors.auditorEmailRequired'))
    }
    try {
      await request.mutateAsync({
        period_id: period.id,
        auditor_email: email.trim(),
        auditor_firm: firm || undefined,
        auditor_name: name || undefined,
        opinion_type: opinion,
        isae_reference: isae,
        notes: notes || undefined,
      })
    } catch (e) {
      throw readableError(e, t)
    }
    setFirm('')
    setName('')
    setEmail('')
    setNotes('')
    onCreated()
  }

  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('publishing.modal.title')}
      description={t('publishing.modal.intro', { period: periodDisplayLabel(period.label, i18n.language) })}
      confirmLabel={t('publishing.modal.create')}
      cancelLabel={t('publishing.modal.cancel')}
      onConfirm={submit}
    >
      <div className="space-y-4">
        <Input
          label={t('publishing.modal.firm')}
          placeholder={t('publishing.modal.firmPlaceholder')}
          value={firm}
          onChange={(e) => setFirm(e.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('publishing.modal.contactName')}
            placeholder={t('publishing.modal.contactNamePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label={t('publishing.modal.contactEmail')}
            placeholder="partner@firm.com"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setEmailError(null)
            }}
            error={emailError ?? undefined}
          />
        </div>
        <div>
          <div className="mb-1.5 text-small font-medium text-[var(--text-primary)]" aria-hidden>
            {t('publishing.modal.level')}
          </div>
          <SegmentedControl
            fullWidth
            aria-label={t('publishing.modal.level')}
            value={opinion}
            onChange={setOpinion}
            options={[
              { value: 'limited', label: t('publishing.modal.limited') },
              { value: 'reasonable', label: t('publishing.modal.reasonable') },
            ]}
          />
        </div>
        <Input
          label={t('publishing.modal.standard')}
          placeholder="ISAE 3000 (Revised)"
          value={isae}
          onChange={(e) => setIsae(e.target.value)}
        />
        <Textarea
          label={t('publishing.modal.notes')}
          placeholder={t('publishing.modal.notesPlaceholder')}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
        />
      </div>
    </ConfirmSheet>
  )
}
