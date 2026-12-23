import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { Input, notify } from '../../../ui'
import { useSavePeriod } from '../queries'
import { getFramework } from '../../../lib/frameworks'
import { frameworkName } from '../../../lib/frameworks'
import StepFrame from '../../../components/StepFrame'
import type { StepProps } from './types'

/** CN issuers: the SSE guideline, HKEX ESG Code and MOF CSDS first (A+H usually picks SSE + HKEX). */
const CN_ORDER = ['cn-sse', 'hkex-esg', 'cn-csds', 'cass-esg']

/** Step 3 — 报告期与披露框架: one reporting year, its dates and deadline, the frameworks it reports against. */
export default function PeriodStep({ state, index, total, onSaved, onBack }: StepProps) {
  const { t, i18n } = useTranslation()
  const cn = state.market === 'cn'
  const existing = state.periods.find((p) => p.year === state.year) ?? null
  const defaultYear = state.year ?? new Date().getFullYear()
  const [year, setYear] = useState(String(defaultYear))
  const [start, setStart] = useState(existing?.startDate ?? `${defaultYear}-01-01`)
  const [end, setEnd] = useState(existing?.endDate ?? `${defaultYear}-12-31`)
  const [deadline, setDeadline] = useState(existing?.submissionDeadline ?? `${defaultYear + 1}-02-28`)
  const [chosen, setChosen] = useState<string[]>(() =>
    state.enabledFrameworks.filter((f) => state.availableFrameworks.includes(f)),
  )
  const save$ = useSavePeriod()
  const [error, setError] = useState<string | null>(null)
  const started = Boolean(state.kickoffAt)

  const available = useMemo(() => {
    const list = [...state.availableFrameworks]
    return cn ? list.sort((a, b) => (CN_ORDER.indexOf(a) + 1 || 99) - (CN_ORDER.indexOf(b) + 1 || 99)) : list
  }, [state.availableFrameworks, cn])

  const y = Number(year)
  const yearInvalid = !Number.isInteger(y) || y < 2015 || y > 2100
  const orderInvalid = !(start < end)
  const deadlineInvalid = !deadline || deadline < start
  const blocked = started
    ? t('setup.period.started')
    : chosen.length === 0
      ? t('setup.period.needFramework')
      : yearInvalid
        ? t('setup.period.yearInvalid')
        : orderInvalid
          ? t('setup.period.orderError')
          : deadlineInvalid
            ? t('setup.period.deadlineInvalid')
            : null

  function onYear(v: string) {
    setYear(v)
    const n = Number(v)
    if (Number.isInteger(n) && n >= 2015 && n <= 2100) {
      setStart(`${n}-01-01`)
      setEnd(`${n}-12-31`)
      setDeadline(`${n + 1}-02-28`)
    }
  }
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))

  async function save() {
    if (blocked) return
    setError(null)
    try {
      await save$.mutateAsync({
        year: y,
        startDate: start,
        endDate: end,
        submissionDeadline: deadline,
        frameworks: chosen,
      })
      notify.success(t('setup.actions.saved'))
      onSaved(true)
    } catch {
      setError(t('setup.errors.save'))
    }
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.period.title')}
      description={t('setup.steps.period.description')}
      onBack={onBack}
      error={error}
      blockedReason={blocked}
      primary={{
        label: t('setup.actions.save'),
        onClick: () => void save(),
        loading: save$.isPending,
        disabled: !!blocked,
        testId: 'setup-save-period',
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label={t('setup.period.year')}
          value={year}
          onChange={(e) => onYear(e.target.value)}
          inputMode="numeric"
          maxLength={4}
          disabled={started}
        />
        <Input
          label={t('setup.period.start')}
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          disabled={started}
        />
        <Input
          label={t('setup.period.end')}
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          disabled={started}
          error={orderInvalid ? t('setup.period.orderError') : undefined}
        />
        <Input
          label={t('setup.period.deadline')}
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          disabled={started}
        />
      </div>
      <p className="mt-2 text-caption text-[var(--text-tertiary)]">
        {cn ? t('setup.period.deadlineHintCn') : t('setup.period.rangeHint')}
      </p>

      <fieldset className="mt-6" disabled={started}>
        <legend className="text-small font-medium text-[var(--text-primary)]">{t('setup.period.frameworks')}</legend>
        <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">
          {cn ? t('setup.period.frameworksHintCn') : t('setup.period.frameworksHint')}
          {state.licensedFrameworks ? ` ${t('setup.period.licensed')}` : ''}
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {available.map((id) => {
            const fw = getFramework(id)
            const on = chosen.includes(id)
            return (
              <label
                key={id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-brand)]/40 ${on ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)]' : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'}`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(id)}
                  className="mt-1 accent-[var(--color-brand)]"
                />
                <span className="min-w-0">
                  <span className="block text-small font-medium text-[var(--text-primary)]">
                    {fw ? frameworkName(fw, i18n.language) : id}
                  </span>
                  {cn && CN_ORDER.slice(0, 2).includes(id) && (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-caption text-[var(--text-secondary)]">
                      <Check className="h-3 w-3" aria-hidden />
                      {t('setup.period.recommended')}
                    </span>
                  )}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
    </StepFrame>
  )
}
