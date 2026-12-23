import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check } from 'lucide-react'
import { Button, SegmentedControl, controlClass } from '../../ui'
import {
  FOCUS_MAX,
  FRAMEWORK_OPTIONS,
  REPORT_LANGUAGES,
  yearOptions,
  type FrameworkId,
  type ReportLanguage,
  type RunConfig,
} from './mock'
import { STAGE_KEYS } from './run'
import { BetaNote, BetaPill } from './chrome'
import { STAGE_ICONS } from './stageIcons'

/**
 * The setup: one headline, one sentence, three choices with sensible defaults
 * and an optional priority, then the one primary action. Beside it, what the
 * run will show, stage by stage.
 */
export default function Landing({
  config,
  onChange,
  onStart,
}: {
  config: RunConfig
  onChange: (next: RunConfig) => void
  onStart: () => void
}) {
  const { t } = useTranslation()
  const ids = useId()
  const [tried, setTried] = useState(false)
  const years = yearOptions()
  const noFramework = config.frameworks.length === 0

  const toggle = (id: FrameworkId) => {
    const on = config.frameworks.includes(id)
    const next = FRAMEWORK_OPTIONS.map((f) => f.id).filter((f) => (f === id ? !on : config.frameworks.includes(f)))
    onChange({ ...config, frameworks: next })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (noFramework) {
      setTried(true)
      return
    }
    onStart()
  }

  return (
    <div className="grid gap-x-16 gap-y-12 pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-small font-medium text-[var(--text-secondary)]">
          {t('future.name')}
          <BetaPill />
        </p>
        <h1 className="type-display mt-3 max-w-[20ch] text-[var(--text-primary)]" style={{ textWrap: 'balance' }}>
          {t('future.landing.title')}
        </h1>
        <p className="type-lead mt-4 max-w-[52ch] text-[var(--text-secondary)]">{t('future.landing.lead')}</p>

        <form onSubmit={submit} noValidate className="mt-7 max-w-[620px]" aria-label={t('future.landing.setup')}>
          <div className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
            <Row label={t('future.landing.year')} labelId={`${ids}-year`}>
              <SegmentedControl
                aria-label={t('future.landing.year')}
                value={String(config.year)}
                onChange={(v) => onChange({ ...config, year: Number(v) })}
                options={years.map((y) => ({ value: String(y), label: String(y) }))}
              />
            </Row>

            <Row label={t('future.landing.frameworks')} labelId={`${ids}-fw`} hint={t('future.landing.frameworksHint')}>
              <div role="group" aria-labelledby={`${ids}-fw`} className="grid gap-2 sm:grid-cols-2">
                {FRAMEWORK_OPTIONS.map((f) => {
                  const on = config.frameworks.includes(f.id)
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={on}
                      data-framework={f.id}
                      onClick={() => toggle(f.id)}
                      className={`group flex min-h-[52px] items-center gap-3 rounded-control border px-3 py-2 text-left transition-[background-color,border-color,transform] duration-micro ease-out active:scale-[0.98] motion-reduce:active:scale-100 ${
                        on
                          ? 'border-[var(--color-accent-line)] bg-[var(--color-accent-tint)]'
                          : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-micro ${
                          on
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--bg-primary)]'
                            : 'border-[var(--border-strong)] text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-small font-medium text-[var(--text-primary)]">
                          {t(`future.frameworks.${f.id}.code`)}
                        </span>
                        <span className="block truncate text-caption text-[var(--text-tertiary)]">
                          {t(`future.frameworks.${f.id}.name`)}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
              {tried && noFramework && (
                <p role="alert" className="mt-2 text-caption text-[var(--status-danger)]">
                  {t('future.landing.needFramework')}
                </p>
              )}
            </Row>

            <Row label={t('future.landing.language')} labelId={`${ids}-lang`}>
              <SegmentedControl<ReportLanguage>
                aria-label={t('future.landing.language')}
                value={config.language}
                onChange={(language) => onChange({ ...config, language })}
                options={REPORT_LANGUAGES.map((l) => ({ value: l, label: t(`future.languages.${l}`) }))}
              />
            </Row>

            <Row label={t('future.landing.focus')} labelFor={`${ids}-focus`} aside={t('future.landing.optional')}>
              <input
                id={`${ids}-focus`}
                type="text"
                maxLength={FOCUS_MAX}
                value={config.focus}
                onChange={(e) => onChange({ ...config, focus: e.target.value })}
                placeholder={t('future.landing.focusPlaceholder')}
                autoComplete="off"
                className={controlClass()}
              />
            </Row>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Button
              type="submit"
              size="xl"
              data-testid="future-start"
              icon={<ArrowRight className="h-4 w-4" aria-hidden />}
              iconPosition="right"
              className="min-w-[200px]"
            >
              {t('future.landing.start')}
            </Button>
            <p className="text-small text-[var(--text-tertiary)]">{t('future.landing.startHint')}</p>
          </div>
        </form>
      </div>

      <aside aria-labelledby={`${ids}-cycle`} className="min-w-0 lg:pt-10">
        <div className="fr-canvas relative overflow-hidden rounded-float border border-[var(--border-default)] bg-[var(--bg-primary)]">
          <div aria-hidden className="fr-ground pointer-events-none absolute inset-0" />
          <div className="relative p-6">
            <h2 id={`${ids}-cycle`} className="text-small font-medium text-[var(--text-primary)]">
              {t('future.landing.cycle')}
            </h2>
            <ol className="mt-5">
              {STAGE_KEYS.map((key, i) => {
                const Icon = STAGE_ICONS[key]
                return (
                  <li key={key} className="relative flex gap-3.5 pb-5 last:pb-0">
                    {i < STAGE_KEYS.length - 1 && (
                      <span
                        aria-hidden
                        className="absolute bottom-0 left-[13px] top-7 w-px bg-[var(--border-default)]"
                      />
                    )}
                    <span
                      aria-hidden
                      className="relative flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--color-accent)]"
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </span>
                    <span className="min-w-0 pt-0.5">
                      <span className="block text-small font-medium text-[var(--text-primary)]">
                        {t(`future.stages.${key}.name`)}
                      </span>
                      <span className="mt-0.5 block text-small text-[var(--text-secondary)]">
                        {t(`future.stages.${key}.summary`)}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
        <BetaNote long className="mt-4" />
      </aside>
    </div>
  )
}

function Row({
  label,
  labelId,
  labelFor,
  hint,
  aside,
  children,
}: {
  label: string
  labelId?: string
  labelFor?: string
  hint?: string
  aside?: string
  children: React.ReactNode
}) {
  const Label = labelFor ? 'label' : 'p'
  return (
    <div className="grid gap-x-6 gap-y-2.5 py-3.5 sm:grid-cols-[168px_minmax(0,1fr)]">
      <div className="sm:pt-1.5">
        <Label id={labelId} htmlFor={labelFor} className="block text-small font-medium text-[var(--text-primary)]">
          {label}
        </Label>
        {aside && <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">{aside}</p>}
      </div>
      <div className="min-w-0">
        {children}
        {hint && <p className="mt-2 text-caption text-[var(--text-tertiary)]">{hint}</p>}
      </div>
    </div>
  )
}
