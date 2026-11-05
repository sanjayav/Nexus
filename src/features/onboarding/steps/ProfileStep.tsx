import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input, Select, notify } from '../../../ui'
import { setupChecklist, type SetupChecklistState } from '../../../lib/api'
import {
  CONSOLIDATION_METHODS, LISTING_VENUES, formatHShareCode, isAShareCode, isHShareCode, validateUscc,
  type ConsolidationMethod, type ListingVenue,
} from '../../../../shared/org/identifiers'
import StepFrame, { ChoiceGroup } from '../components/StepFrame'
import type { StepProps } from './types'

/** Step 1 — 组织信息: legal identity, China identifiers, consolidation method. */
export default function ProfileStep({ state, index, total, onSaved, onBack }: StepProps) {
  const { t } = useTranslation()
  const p = state.profile
  const cn = state.market === 'cn'
  const [f, setF] = useState({
    name: p.name ?? '',
    nameZh: p.nameZh ?? '',
    legalName: p.legalName ?? '',
    legalNameZh: p.legalNameZh ?? '',
    uscc: p.uscc ?? '',
    stockCodeA: p.stockCodeA ?? '',
    stockCodeH: p.stockCodeH ?? '',
    listingVenue: (p.listingVenue ?? '') as ListingVenue | '',
    industry: p.industry ?? '',
    consolidationMethod: (p.consolidationMethod ?? null) as ConsolidationMethod | null,
  })
  const [touched, setTouched] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF(x => ({ ...x, [k]: v })); setServerErrors(e => ({ ...e, [k]: '' })) }

  const errors: Record<string, string | undefined> = {}
  if (!f.name.trim()) errors.name = t('setup.profile.required', { field: t('setup.profile.name') })
  if (!f.legalName.trim()) errors.legalName = t('setup.profile.required', { field: t('setup.profile.legalName') })
  if (cn && !f.legalNameZh.trim()) errors.legalNameZh = t('setup.profile.required', { field: t('setup.profile.legalNameZh') })
  if (f.uscc.trim()) {
    const v = validateUscc(f.uscc)
    if (!v.ok) errors.uscc = t(`setup.profile.usccErrors.${v.error}`)
  } else if (cn) errors.uscc = t('setup.profile.usccErrors.length')
  if (f.stockCodeA.trim() && !isAShareCode(f.stockCodeA)) errors.stockCodeA = t('setup.profile.stockInvalid')
  if (f.stockCodeH.trim() && !isHShareCode(f.stockCodeH)) errors.stockCodeH = t('setup.profile.stockInvalid')
  if (!f.consolidationMethod) errors.consolidationMethod = t('setup.profile.required', { field: t('setup.profile.consolidation') })
  for (const [k, v] of Object.entries(serverErrors)) if (v) errors[k] = v
  const invalid = Object.values(errors).some(Boolean)
  const show = (k: string) => (touched || serverErrors[k] ? errors[k] : undefined)

  async function save() {
    setTouched(true)
    setError(null)
    if (invalid) return
    setSaving(true)
    try {
      const next = await setupChecklist.saveProfile({
        name: f.name.trim(), nameZh: f.nameZh.trim() || null, legalName: f.legalName.trim(), legalNameZh: f.legalNameZh.trim() || null,
        uscc: f.uscc.trim() || null, stockCodeA: f.stockCodeA.trim() || null, stockCodeH: f.stockCodeH.trim() || null,
        listingVenue: f.listingVenue || null, industry: f.industry.trim() || null, consolidationMethod: f.consolidationMethod,
      })
      notify.success(t('setup.actions.saved'))
      onSaved(next as SetupChecklistState, true)
    } catch (e) {
      const fields = (e as { body?: { fields?: Record<string, string> } }).body?.fields
      if (fields) {
        const mapped: Record<string, string> = {}
        for (const [k, v] of Object.entries(fields)) mapped[k] = k === 'uscc' ? t(`setup.profile.usccErrors.${v === 'taken' ? 'taken' : v}`) : t('setup.profile.stockInvalid')
        setServerErrors(mapped)
      } else setError(t('setup.errors.save'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.profile.title')}
      description={t('setup.steps.profile.description')}
      onBack={onBack}
      error={error}
      blockedReason={touched && invalid ? t('setup.profile.fixErrors') : null}
      primary={{ label: t('setup.actions.save'), onClick: () => void save(), loading: saving, testId: 'setup-save-profile' }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label={t('setup.profile.legalName')} value={f.legalName} onChange={e => set('legalName', e.target.value)} error={show('legalName')} autoComplete="organization" />
        <Input label={t('setup.profile.name')} value={f.name} onChange={e => set('name', e.target.value)} error={show('name')} />
        <Input label={t('setup.profile.legalNameZh')} value={f.legalNameZh} onChange={e => set('legalNameZh', e.target.value)} error={show('legalNameZh')} lang="zh-CN" />
        <Input label={t('setup.profile.nameZh')} value={f.nameZh} onChange={e => set('nameZh', e.target.value)} lang="zh-CN" />
        <Input
          label={cn ? t('setup.profile.uscc') : t('setup.profile.usccOptional')}
          value={f.uscc}
          onChange={e => set('uscc', e.target.value.toUpperCase())}
          error={show('uscc')}
          hint={t('setup.profile.usccHint')}
          maxLength={22}
          spellCheck={false}
          autoCapitalize="characters"
          className="sm:col-span-2"
          inputMode="text"
        />
        <Select
          label={t('setup.profile.exchange')}
          value={f.listingVenue}
          onChange={e => set('listingVenue', e.target.value as ListingVenue | '')}
          placeholder={t('setup.profile.exchangePlaceholder')}
          options={LISTING_VENUES.map(v => ({ value: v, label: t(`setup.profile.venues.${v}`) }))}
        />
        <Input label={t('setup.profile.industry')} value={f.industry} onChange={e => set('industry', e.target.value)} />
        <Input label={t('setup.profile.aShare')} value={f.stockCodeA} onChange={e => set('stockCodeA', e.target.value.trim())} error={show('stockCodeA')} inputMode="numeric" maxLength={6} hint={t('setup.profile.aShareHint')} />
        <Input
          label={t('setup.profile.hShare')}
          value={f.stockCodeH}
          onChange={e => set('stockCodeH', e.target.value.trim())}
          error={show('stockCodeH')}
          inputMode="numeric"
          maxLength={5}
          hint={t('setup.profile.hShareHint', { example: isHShareCode(f.stockCodeH) ? formatHShareCode(f.stockCodeH) : '00700.HK' })}
        />
        <div className="sm:col-span-2">
          <ChoiceGroup
            legend={t('setup.profile.consolidation')}
            name="consolidation"
            value={f.consolidationMethod}
            onChange={v => set('consolidationMethod', v)}
            options={CONSOLIDATION_METHODS.map(m => ({ value: m, label: t(`setup.profile.methods.${m}.label`), hint: t(`setup.profile.methods.${m}.hint`) }))}
          />
          {show('consolidationMethod') && <p className="mt-1 text-[length:var(--text-xs)] text-[var(--accent-red)]">{show('consolidationMethod')}</p>}
        </div>
      </div>
    </StepFrame>
  )
}
