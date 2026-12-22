import { useTranslation } from 'react-i18next'
import { CheckCircle2 } from 'lucide-react'
import type { Scope3MethodResult } from '../../../calculators/scope3'
import { useFmt } from '../../../lib/fmt'
import { StatusPill } from '../../../ui'
import {
  BuiltInFactorProvenance,
  LibraryFactorProvenance,
  ResultLedger,
  localizeNote,
  readBreakdown,
} from '../../../components/factors'

/** The result card before anything is calculated: says what will appear here. */
export function ResultPlaceholder() {
  const { t } = useTranslation()
  const steps = [t('scope3.result.step1'), t('scope3.result.step2'), t('scope3.result.step3')]
  return (
    <section className="surface-paper overflow-hidden" aria-label={t('scope3.page.result')}>
      <div className="px-5 pt-4 pb-5">
        <span className="text-caption font-medium text-[var(--text-tertiary)]">{t('scope3.page.result')}</span>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="type-figure type-display text-[var(--text-quaternary)]" aria-hidden>
            —
          </span>
          <span className="text-small font-medium text-[var(--text-quaternary)]">tCO₂e</span>
        </div>
      </div>
      <ol className="border-t border-[var(--border-subtle)] px-5 py-4 space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2.5 text-small text-[var(--text-secondary)]">
            <span
              className="w-5 h-5 rounded-full bg-[var(--bg-secondary)] text-caption tabular-nums text-[var(--text-tertiary)] grid place-items-center flex-shrink-0"
              aria-hidden
            >
              {i + 1}
            </span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Result → working → factor provenance, in one card. */
export default function Scope3Result({
  result,
  saved,
  onOpenData,
}: {
  result: Scope3MethodResult
  saved: boolean
  onOpenData: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const { factor, rows } = readBreakdown(t, result.breakdown)
  // A built-in factor carries the method note as its basis; otherwise the note is a footnote.
  const noteInProvenance = !result.ef_used && factor != null
  const footNote = result.notes && !noteInProvenance ? localizeNote(t, result.notes) : null

  return (
    <ResultLedger
      label={t('scope3.page.result')}
      value={result.co2e_tonnes}
      format={(n) => f.exact(n)}
      unit="tCO₂e"
      status={
        saved ? (
          <StatusPill tone="success" size="sm" icon={<CheckCircle2 />}>
            {t('scope3.page.savedAsDraft')}
          </StatusPill>
        ) : undefined
      }
      rows={rows.map((r) => ({
        label: r.label,
        value:
          typeof r.value === 'number'
            ? `${f.number(r.value, { maxFraction: 4 })}${r.unit ? ` ${r.unit}` : ''}`
            : r.value,
      }))}
      footnote={
        footNote || saved ? (
          <span className="flex flex-col gap-2">
            {footNote && <span>{footNote}</span>}
            {saved && (
              <button
                type="button"
                onClick={onOpenData}
                className="self-start font-medium text-[var(--color-brand)] hover:underline whitespace-nowrap"
              >
                {t('scope3.page.viewInIngestion')}
              </button>
            )}
          </span>
        ) : undefined
      }
    >
      {result.ef_used ? (
        <LibraryFactorProvenance ef={result.ef_used} />
      ) : (
        factor && <BuiltInFactorProvenance factor={factor} note={result.notes} />
      )}
    </ResultLedger>
  )
}
