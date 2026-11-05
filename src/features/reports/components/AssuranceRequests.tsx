/**
 * Assurance requests for a reporting period: request an engagement, share the
 * one-time auditor upload link (/assure/:token), rotate or withdraw it.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Copy, RotateCw, X } from 'lucide-react'
import { orgStore, type AssuranceRequest, type ReportingPeriod } from '../../../lib/orgStore'
import { useFmt } from '../../../lib/fmt'
import Button from '../../../ui/Button'
import { ConfirmSheet, StatusPill, notify, type useConfirm } from '../../../ui'
import { riseIn } from '../../../ui/motion'

/* ── Assurance ───────────────────────────────────────────────────────── */

export function AssuranceRow({ req, i, onChange, confirm }: { req: AssuranceRequest; i: number; onChange: () => void; confirm: ReturnType<typeof useConfirm> }) {
  const { t } = useTranslation()
  const f = useFmt()
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<string | null>(null)

  const showLink = async (rotate: boolean) => {
    if (rotate && !(await confirm({ title: t('publishing.assuranceRow.confirmRotateTitle'), description: t('publishing.assuranceRow.confirmRotate'), confirmLabel: t('publishing.assuranceRow.rotate'), tone: 'destructive' }))) return
    setBusy(true)
    try {
      const { upload_token } = rotate ? await orgStore.rotateAssuranceToken(req.id) : await orgStore.getAssuranceUploadLink(req.id)
      const url = `${window.location.origin}/assure/${upload_token}`
      setLink(url)
      try {
        await navigator.clipboard.writeText(url)
        notify.success(t(rotate ? 'publishing.assuranceRow.rotatedCopied' : 'publishing.assuranceRow.copied'))
      } catch {
        notify.info(t('publishing.assuranceRow.copyManually'))
      }
    } catch (e) {
      notify.error(t('publishing.errors.unableToGetLink'), { description: e instanceof Error ? e.message : undefined })
    } finally {
      setBusy(false)
    }
  }

  const withdraw = async () => {
    if (!(await confirm({ title: t('publishing.assuranceRow.confirmWithdraw'), description: t('publishing.assuranceRow.confirmWithdrawBody'), confirmLabel: t('publishing.assuranceRow.withdraw'), tone: 'destructive' }))) return
    setBusy(true)
    try {
      await orgStore.withdrawAssurance(req.id)
      notify.success(t('publishing.assuranceRow.withdrawn'))
      onChange()
    } catch (e) {
      notify.error(t('publishing.errors.failed'), { description: e instanceof Error ? e.message : undefined })
    } finally {
      setBusy(false)
    }
  }

  const tone = req.status === 'signed' ? 'success' : req.status === 'pending' ? 'warning' : 'neutral'
  return (
    <motion.div {...riseIn(i)} className="surface-paper p-5">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="type-small font-semibold text-[var(--text-primary)]">{req.auditor_firm ?? req.auditor_name ?? req.auditor_email}</span>
            <StatusPill tone={tone} size="sm" dot={req.status === 'pending'}>{t(`publishing.assuranceRow.status.${req.status}`, { defaultValue: req.status })}</StatusPill>
            {req.opinion_type && <span className="chip">{req.opinion_type === 'reasonable' ? t('publishing.assuranceRow.reasonable') : t('publishing.assuranceRow.limited')}</span>}
          </div>
          <div className="text-caption text-[var(--text-tertiary)] mt-1">
            {t('publishing.assuranceRow.requested', { email: req.auditor_email, date: f.date(req.requested_at) })}
            {req.signed_at && t('publishing.assuranceRow.signedBy', { date: f.date(req.signed_at), name: req.signed_by })}
          </div>
          {req.notes && <p className="type-small text-[var(--text-secondary)] mt-2 max-w-[70ch]">{req.notes}</p>}
          {req.statement_sha256 && (
            <div className="text-caption text-[var(--text-tertiary)] mt-2 font-mono">{t('publishing.assuranceRow.statementHash', { hash: req.statement_sha256.slice(0, 20) })}</div>
          )}
          {link && (
            <div className="mt-3 p-3 rounded-[var(--radius-md)] bg-[var(--bg-secondary)]">
              <div className="text-caption font-semibold text-[var(--text-secondary)] mb-1">{t('publishing.assuranceRow.linkCopied')}</div>
              <code className="font-mono text-caption text-[var(--color-brand-strong)] break-all">{link}</code>
              <div className="text-caption text-[var(--text-tertiary)] mt-1.5">{t('publishing.assuranceRow.linkHelp')}</div>
            </div>
          )}
        </div>
        {req.status === 'pending' && (
          <div className="flex items-center gap-1.5 flex-wrap flex-shrink-0">
            <Button size="sm" variant="secondary" icon={<Copy className="w-3.5 h-3.5" />} onClick={() => void showLink(false)} disabled={busy}>{t('publishing.assuranceRow.copyLink')}</Button>
            <Button size="sm" variant="ghost" icon={<RotateCw className="w-3.5 h-3.5" />} onClick={() => void showLink(true)} disabled={busy}>{t('publishing.assuranceRow.rotate')}</Button>
            <Button size="sm" variant="ghost" icon={<X className="w-3.5 h-3.5" />} onClick={() => void withdraw()} disabled={busy}>{t('publishing.assuranceRow.withdraw')}</Button>
          </div>
        )}
      </div>
    </motion.div>
  )
}

export function RequestAssuranceSheet({ open, onOpenChange, period, onCreated }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  period: ReportingPeriod
  onCreated: () => void
}) {
  const { t } = useTranslation()
  const [firm, setFirm] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [opinion, setOpinion] = useState<'limited' | 'reasonable'>('limited')
  const [isae, setIsae] = useState('ISAE 3000 (Revised)')
  const [notes, setNotes] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)

  useEffect(() => { if (open) setEmailError(null) }, [open])

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setEmailError(t('publishing.errors.auditorEmailRequired'))
      throw new Error(t('publishing.errors.auditorEmailRequired'))
    }
    await orgStore.requestAssurance({
      period_id: period.id,
      auditor_email: email.trim(),
      auditor_firm: firm || undefined,
      auditor_name: name || undefined,
      opinion_type: opinion,
      isae_reference: isae,
      notes: notes || undefined,
    })
    setFirm(''); setName(''); setEmail(''); setNotes('')
    onCreated()
  }

  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('publishing.modal.title')}
      description={t('publishing.modal.intro', { period: period.label })}
      confirmLabel={t('publishing.modal.create')}
      cancelLabel={t('publishing.modal.cancel')}
      onConfirm={submit}
    >
      <div className="space-y-3.5">
        <Field label={t('publishing.modal.firm')} placeholder={t('publishing.modal.firmPlaceholder')} value={firm} onChange={setFirm} />
        <Field label={t('publishing.modal.contactName')} placeholder={t('publishing.modal.contactNamePlaceholder')} value={name} onChange={setName} />
        <Field label={t('publishing.modal.contactEmail')} placeholder="partner@firm.com" value={email} onChange={v => { setEmail(v); setEmailError(null) }} type="email" error={emailError} required />
        <fieldset>
          <legend className="text-small font-semibold text-[var(--text-secondary)] mb-1.5">{t('publishing.modal.level')}</legend>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup">
            {(['limited', 'reasonable'] as const).map(o => (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={opinion === o}
                onClick={() => setOpinion(o)}
                className={`h-10 rounded-[var(--radius-md)] border text-small font-semibold transition-colors ${opinion === o ? 'border-[var(--border-focus)] bg-[var(--color-brand-soft)] text-[var(--text-primary)]' : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'}`}
              >
                {o === 'limited' ? t('publishing.modal.limited') : t('publishing.modal.reasonable')}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label={t('publishing.modal.standard')} placeholder="ISAE 3000 (Revised)" value={isae} onChange={setIsae} />
        <Field label={t('publishing.modal.notes')} placeholder={t('publishing.modal.notesPlaceholder')} value={notes} onChange={setNotes} as="textarea" />
      </div>
    </ConfirmSheet>
  )
}

function Field({ label, placeholder, value, onChange, type = 'text', as = 'input', error, required }: {
  label: string; placeholder?: string; value: string; onChange: (v: string) => void; type?: string; as?: 'input' | 'textarea'; error?: string | null; required?: boolean
}) {
  const cls = `w-full px-3 rounded-[var(--radius-md)] border bg-[var(--bg-primary)] type-small text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none transition-colors ${error ? 'border-[var(--status-danger)]' : 'border-[var(--border-default)] focus:border-[var(--border-focus)]'}`
  return (
    <label className="block">
      <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{label}</span>
      {as === 'textarea'
        ? <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={3} className={`${cls} py-2.5 resize-none`} />
        : <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} required={required} aria-invalid={!!error} className={`${cls} h-10`} />}
      {error && <span role="alert" className="text-caption text-[var(--status-danger)] mt-1 block">{error}</span>}
    </label>
  )
}

