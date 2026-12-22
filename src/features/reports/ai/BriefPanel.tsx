import { Lock, Play, RefreshCw, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, SegmentedControl, Select } from '../../../ui'
import { SECTIONS_BY_FRAMEWORK, TONES, type DraftTone } from './catalogue'

export interface Brief {
  framework: string
  section: string
  tone: DraftTone
}

/**
 * The drafting brief — a quiet settings rail: framework, section, tone, the
 * one primary action, and the three promises the drafter keeps.
 */
export default function BriefPanel({
  brief,
  frameworks,
  onFramework,
  onSection,
  onTone,
  onDraft,
  busy,
  locked,
  checking,
  hasDraft,
}: {
  brief: Brief
  frameworks: string[]
  onFramework: (id: string) => void
  onSection: (value: string) => void
  onTone: (tone: DraftTone) => void
  onDraft: () => void
  busy: boolean
  locked: boolean
  checking: boolean
  hasDraft: boolean
}) {
  const { t } = useTranslation()
  const sections = SECTIONS_BY_FRAMEWORK[brief.framework] ?? []
  const off = busy || locked

  return (
    <aside
      aria-labelledby="ai-brief"
      className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5 lg:sticky lg:top-4"
    >
      <h2 id="ai-brief" className="type-h3 text-[var(--text-primary)]">
        {t('aiReport.brief.title')}
      </h2>
      <p className="mt-1 text-caption text-[var(--text-tertiary)]">{t('aiReport.brief.body')}</p>
      <div className="mt-5 space-y-4">
        <Select
          label={t('aiReport.fields.framework')}
          value={brief.framework}
          onChange={(e) => onFramework(e.target.value)}
          options={frameworks.map((id) => ({ value: id, label: t(`aiReport.frameworks.${id}`) }))}
          disabled={off}
        />
        <Select
          label={t('aiReport.fields.section')}
          value={brief.section}
          onChange={(e) => onSection(e.target.value)}
          options={sections.map((o) => ({ value: o.value, label: t(`aiReport.sections.${o.key}`) }))}
          disabled={off || sections.length === 0}
        />
        <div>
          <p className="mb-1.5 text-small font-medium text-[var(--text-primary)]" aria-hidden>
            {t('aiReport.fields.tone')}
          </p>
          <SegmentedControl
            fullWidth
            aria-label={t('aiReport.fields.tone')}
            value={brief.tone}
            onChange={onTone}
            options={TONES.map((v) => ({ value: v, label: t(`aiReport.tones.${v}`), disabled: off }))}
          />
        </div>
      </div>
      <Button
        className="mt-6"
        fullWidth
        size="lg"
        onClick={onDraft}
        disabled={off || checking || !brief.section}
        loading={busy}
        icon={
          locked ? (
            <Lock className="h-4 w-4" />
          ) : busy ? undefined : hasDraft ? (
            <RefreshCw className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4" />
          )
        }
      >
        {locked
          ? t('aiReport.buttons.unavailable')
          : busy
            ? t('aiReport.buttons.drafting')
            : hasDraft
              ? t('aiReport.buttons.regenerate')
              : t('aiReport.buttons.draft')}
      </Button>
      <ul className="mt-5 space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-caption text-[var(--text-secondary)]">
        {(['anchored', 'gaps', 'labelled'] as const).map((k) => (
          <li key={k} className="flex items-start gap-2">
            <ShieldCheck className="mt-px h-3.5 w-3.5 flex-shrink-0 text-[var(--color-brand)]" aria-hidden />
            <span>{t(`aiReport.assurances.${k}`)}</span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
