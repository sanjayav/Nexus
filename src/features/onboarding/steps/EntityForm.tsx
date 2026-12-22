import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, X } from 'lucide-react'
import type { EntityType, OrgEntity } from '../../../lib/api/org'
import { Button, Input } from '../../../ui'

/** Inline add / edit form for one unit or site of the structure tree. */
export default function EntityForm({
  initial,
  type,
  onSubmit,
  onCancel,
}: {
  initial?: OrgEntity
  type: EntityType
  onSubmit: (v: { name: string; equity?: number; includedFrom?: string }) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial?.name ?? '')
  const [equity, setEquity] = useState(initial?.equity != null ? String(initial.equity) : '')
  const [includedFrom, setIncludedFrom] = useState(initial?.includedFrom ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const unit = type === 'subsidiary' || type === 'business_unit'
  const eq = equity.trim() === '' ? undefined : Number(equity)
  const eqInvalid = eq !== undefined && (!Number.isFinite(eq) || eq < 0 || eq > 100)

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    if (!name.trim() || eqInvalid) {
      setErr(!name.trim() ? t('setup.entities.nameRequired') : t('setup.entities.equityInvalid'))
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await onSubmit({
        name: name.trim(),
        equity: unit ? eq : undefined,
        includedFrom: unit && includedFrom ? includedFrom : undefined,
      })
    } catch {
      setErr(t('setup.errors.save'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex w-full flex-wrap items-end gap-2"
      aria-label={
        initial ? t('setup.entities.renameForm') : unit ? t('setup.entities.addUnit') : t('setup.entities.addSite')
      }
    >
      <Input
        label={
          unit
            ? t('setup.entities.unitName')
            : type === 'group'
              ? t('setup.entities.groupName')
              : t('setup.entities.siteName')
        }
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="min-w-[180px] flex-1"
        autoFocus
      />
      {unit && (
        <>
          <Input
            label={t('setup.entities.equity')}
            value={equity}
            onChange={(e) => setEquity(e.target.value)}
            inputMode="decimal"
            className="w-[120px]"
            error={eqInvalid ? t('setup.entities.equityInvalid') : undefined}
          />
          <Input
            label={t('setup.entities.includedFrom')}
            type="date"
            value={includedFrom}
            onChange={(e) => setIncludedFrom(e.target.value)}
            className="w-[170px]"
          />
        </>
      )}
      <div className="flex gap-1.5 pb-0.5">
        <Button type="submit" size="sm" loading={busy} icon={<Check className="h-3.5 w-3.5" aria-hidden />}>
          {t('setup.entities.save')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
          icon={<X className="h-3.5 w-3.5" aria-hidden />}
        >
          {t('setup.entities.cancel')}
        </Button>
      </div>
      {err && (
        <p role="alert" className="w-full text-caption text-[var(--status-danger)]">
          {err}
        </p>
      )}
    </form>
  )
}
