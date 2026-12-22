import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Input, SegmentedControl, SideSheet, Textarea, controlClass } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { OrgTarget } from '../api'
import {
  KINDS,
  KIND_ACCENT,
  SCOPE_OPTIONS,
  STATUSES,
  formFor,
  kindHelper,
  kindLabel,
  scopeLabel,
  statusLabel,
  targetValueOf,
  validateForm,
  type FormErrorKey,
  type TargetForm,
} from './model'

interface Props {
  open: boolean
  /** null = a new target. */
  initial: OrgTarget | null
  busy: boolean
  onCancel: () => void
  onSave: (form: TargetForm) => void
}

/**
 * Add or edit a climate target. Field errors show after the first save
 * attempt, except the year order which is checked live.
 */
export default function TargetEditor(props: Props) {
  // Remount per target so the form starts from that target's values.
  return <EditorSheet key={props.open ? (props.initial?.id ?? 'new') : 'closed'} {...props} />
}

function EditorSheet({ open, initial, busy, onCancel, onSave }: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  const [form, setForm] = useState<TargetForm>(() => formFor(initial))
  const [tried, setTried] = useState(false)
  const set = <K extends keyof TargetForm>(key: K, value: TargetForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const errors = validateForm(form)
  const valid = Object.keys(errors).length === 0
  const show = (k: FormErrorKey) => {
    const key = tried || k === 'target_year' ? errors[k] : undefined
    return key ? t(`climateTargets.editor.errors.${key}`) : undefined
  }
  const submit = () => {
    setTried(true)
    if (valid && !busy) onSave(form)
  }
  const numberField =
    (k: 'baseline_year' | 'target_year' | 'baseline_value' | 'target_reduction_pct') =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      set(k, e.target.value === '' ? Number.NaN : Number(e.target.value))
  const shown = (v: number) => (Number.isFinite(v) ? v : '')

  return (
    <SideSheet
      open={open}
      onClose={onCancel}
      busy={busy}
      width={560}
      title={initial ? t('climateTargets.editor.editTitle') : t('climateTargets.editor.addTitle')}
      description={t('climateTargets.editor.subtitle')}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={submit}
            loading={busy}
            icon={initial ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          >
            {initial ? t('climateTargets.editor.saveChanges') : t('climateTargets.editor.create')}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        noValidate
      >
        <fieldset>
          <legend className="mb-1.5 text-small font-medium text-[var(--text-primary)]">
            {t('climateTargets.editor.kind')}
          </legend>
          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            role="radiogroup"
            aria-label={t('climateTargets.editor.kind')}
          >
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={form.kind === k}
                onClick={() => set('kind', k)}
                className="pressable flex flex-col items-start rounded-[var(--radius-lg)] border border-[var(--border-default)] p-3 text-left transition-colors duration-micro hover:border-[var(--border-strong)] aria-checked:border-[var(--color-brand)] aria-checked:bg-[var(--color-brand-soft)]"
              >
                <span className="mb-1 flex items-center gap-2">
                  <span className="h-3 w-1 rounded-full" style={{ background: KIND_ACCENT[k] }} aria-hidden />
                  <span className="text-small font-semibold text-[var(--text-primary)]">{kindLabel(t, k)}</span>
                </span>
                <span className="text-caption text-[var(--text-tertiary)]">{kindHelper(t, k)}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <Input
          id="tg-label"
          label={t('climateTargets.editor.label')}
          value={form.label}
          onChange={(e) => set('label', e.target.value)}
          placeholder={t('climateTargets.editor.labelPlaceholder')}
          error={show('label')}
        />

        <Field label={t('climateTargets.editor.scopeCoverage')}>
          <SegmentedControl
            aria-label={t('climateTargets.editor.scopeCoverage')}
            value={form.scope_coverage}
            onChange={(v) => set('scope_coverage', v)}
            options={SCOPE_OPTIONS.map((s) => ({ value: s, label: scopeLabel(t, s) }))}
            fullWidth
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Input
            id="tg-by"
            type="number"
            inputMode="numeric"
            min={1990}
            max={2100}
            label={t('climateTargets.editor.baselineYear')}
            value={shown(form.baseline_year)}
            onChange={numberField('baseline_year')}
            error={show('baseline_year')}
            className="tabular-nums"
          />
          <Input
            id="tg-ty"
            type="number"
            inputMode="numeric"
            min={1990}
            max={2100}
            label={t('climateTargets.editor.targetYear')}
            value={shown(form.target_year)}
            onChange={numberField('target_year')}
            error={show('target_year')}
            className="tabular-nums"
          />
        </div>

        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Input
            id="tg-bv"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            label={t('climateTargets.editor.baselineValue')}
            value={shown(form.baseline_value)}
            onChange={numberField('baseline_value')}
            error={show('baseline_value')}
            className="tabular-nums"
          />
          <Input
            id="tg-unit"
            label={t('climateTargets.editor.unit')}
            value={form.baseline_unit}
            onChange={(e) => set('baseline_unit', e.target.value)}
            placeholder="tCO2e"
          />
        </div>

        <div>
          <label htmlFor="tg-pct" className="mb-1.5 block text-small font-medium text-[var(--text-primary)]">
            {t('climateTargets.editor.reductionPct')}
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={1}
              max={100}
              step={1}
              value={Number.isFinite(form.target_reduction_pct) ? form.target_reduction_pct : 0}
              aria-label={t('climateTargets.editor.reductionPct')}
              onChange={numberField('target_reduction_pct')}
              className="h-9 flex-1 accent-[var(--color-brand)]"
            />
            <div className="relative w-24">
              <input
                id="tg-pct"
                type="number"
                inputMode="decimal"
                min={1}
                max={100}
                value={shown(form.target_reduction_pct)}
                onChange={numberField('target_reduction_pct')}
                aria-invalid={show('target_reduction_pct') ? true : undefined}
                aria-describedby={show('target_reduction_pct') ? 'tg-pct-msg' : undefined}
                className={`${controlClass({ invalid: Boolean(show('target_reduction_pct')) })} pr-7 text-right tabular-nums`}
              />
              <span
                className="absolute right-3 top-1/2 -translate-y-1/2 text-caption text-[var(--text-tertiary)]"
                aria-hidden
              >
                %
              </span>
            </div>
          </div>
          {show('target_reduction_pct') && (
            <p id="tg-pct-msg" role="alert" className="mt-1.5 text-caption text-[var(--status-danger)]">
              {show('target_reduction_pct')}
            </p>
          )}
        </div>
        <p
          className="-mt-2 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2 text-caption tabular-nums text-[var(--text-secondary)]"
          aria-live="polite"
        >
          {t('climateTargets.editor.projection', {
            year: form.target_year,
            value: f.number(targetValueOf(form.baseline_value || 0, form.target_reduction_pct || 0), {
              maxFraction: 1,
            }),
            unit: f.unit(form.baseline_unit),
          })}
        </p>

        <Field label={t('climateTargets.editor.status')}>
          <SegmentedControl
            aria-label={t('climateTargets.editor.status')}
            value={form.status}
            onChange={(v) => set('status', v)}
            options={STATUSES.map((s) => ({ value: s, label: statusLabel(t, s) }))}
            fullWidth
          />
        </Field>

        <Textarea
          id="tg-notes"
          label={t('climateTargets.editor.notes')}
          value={form.notes}
          rows={3}
          onChange={(e) => set('notes', e.target.value)}
          placeholder={t('climateTargets.editor.notesPlaceholder')}
        />
      </form>
    </SideSheet>
  )
}
