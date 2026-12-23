import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FileCode2, FileText, FileType2, type LucideIcon } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import {
  CONTENTS,
  EMISSIONS_TOTAL,
  EXPORT_FORMATS,
  INDEX_ROWS,
  KPIS,
  REPORT_PAGES,
  solarSharePct,
  type ReportLanguage,
} from '../mock'
import { CountUp, Group, Reveal, Tick } from '../parts'
import { useStage } from '../stage'

const FORMAT_ICONS: Record<(typeof EXPORT_FORMATS)[number], LucideIcon> = {
  pdf: FileText,
  word: FileType2,
  xbrl: FileCode2,
}
const EDITIONS: Record<ReportLanguage, ReadonlyArray<'zh' | 'en'>> = { zh: ['zh'], en: ['en'], both: ['zh', 'en'] }

/**
 * Publish: the finished report as four pages (cover, contents, key figures,
 * framework index), the export formats, and what the run added up to.
 */
export default function PublishStage() {
  const { t } = useTranslation()
  const f = useFmt()
  const { beat, config, totals } = useStage()
  const whole = (n: number) => f.number(Math.round(n), { precision: 0 })
  const ltifr = KPIS.find((k) => k.id === 'ltifr')?.current ?? 0
  const index = INDEX_ROWS.filter((r) => config.frameworks.includes(r.framework)).slice(0, 6)
  const editions = EDITIONS[config.language].map((l) => t(`future.languages.${l}`)).join(' + ')

  const summary: ReadonlyArray<{ id: 'disclosures' | 'values' | 'evidence' | 'days'; value: number }> = [
    { id: 'disclosures', value: totals.disclosures },
    { id: 'values', value: totals.values },
    { id: 'evidence', value: totals.evidenceLinked },
    { id: 'days', value: totals.daysSaved },
  ]

  return (
    <div className="space-y-6">
      <Group
        label={t('future.publish.preview')}
        aside={
          <Reveal at={1}>
            {t('future.publish.pages', { n: REPORT_PAGES })} · {t('future.publish.editions', { languages: editions })}
          </Reveal>
        }
      >
        <div data-testid="future-preview" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Reveal at={0}>
            <Page label={t('future.publish.cover.aria')} cover>
              <div className="flex h-full flex-col justify-between">
                <div>
                  <p className="text-[11px] leading-4 text-[var(--text-secondary)]">{t('future.mock.org')}</p>
                  <p className="mt-1 font-display text-[15px] font-semibold leading-[1.25] text-[var(--text-primary)]">
                    {t('future.publish.cover.title')}
                  </p>
                </div>
                <div>
                  <span aria-hidden className="block h-px w-full bg-[var(--color-accent-line)]" />
                  <p className="type-figure mt-2 text-[30px] leading-8 text-[var(--color-accent)]">{config.year}</p>
                </div>
              </div>
            </Page>
          </Reveal>

          <Reveal at={1}>
            <Page label={t('future.publish.contents.title')}>
              <PageTitle>{t('future.publish.contents.title')}</PageTitle>
              <ol className="mt-2 space-y-1">
                {CONTENTS.map((c, i) => (
                  <li
                    key={c}
                    className="flex items-baseline gap-1.5 text-[10px] leading-[14px] text-[var(--text-secondary)]"
                  >
                    <span className="truncate">{t(`future.publish.contents.${c}`)}</span>
                    <span aria-hidden className="min-w-2 flex-1 border-b border-dotted border-[var(--border-strong)]" />
                    <span className="tabular-nums text-[var(--text-tertiary)]">{4 + i * 14}</span>
                  </li>
                ))}
              </ol>
            </Page>
          </Reveal>

          <Reveal at={1} delay={0.12}>
            <Page label={t('future.publish.kpiPage.title')}>
              <PageTitle>{t('future.publish.kpiPage.title')}</PageTitle>
              <dl className="mt-2 space-y-1.5">
                {(
                  [
                    ['emissions', whole(EMISSIONS_TOTAL)],
                    ['renewable', `${f.number(solarSharePct, { precision: 1 })}%`],
                    ['ltifr', f.number(ltifr, { precision: 2 })],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dd className="type-figure text-[15px] leading-5 text-[var(--text-primary)]">{v}</dd>
                    <dt className="truncate text-[10px] leading-[14px] text-[var(--text-tertiary)]">
                      {t(`future.publish.kpiPage.${k}`)}
                    </dt>
                  </div>
                ))}
              </dl>
            </Page>
          </Reveal>

          <Reveal at={1} delay={0.24}>
            <Page label={t('future.publish.indexPage.title')}>
              <PageTitle>{t('future.publish.indexPage.title')}</PageTitle>
              <ul className="mt-2 space-y-1">
                {index.map((r) => (
                  <li
                    key={`${r.framework}-${r.code}`}
                    className="flex items-baseline justify-between gap-2 text-[10px] leading-[14px]"
                  >
                    <span className="truncate text-[var(--text-secondary)]">
                      {t(`future.frameworks.${r.framework}.code`)} {r.code}
                    </span>
                    <span className="flex-shrink-0 tabular-nums text-[var(--text-tertiary)]">
                      {t('future.publish.indexPage.page', { n: r.page })}
                    </span>
                  </li>
                ))}
              </ul>
            </Page>
          </Reveal>
        </div>
      </Group>

      <Reveal at={2}>
        <Group label={t('future.publish.exports')}>
          <ul className="grid gap-px overflow-hidden rounded-control border border-[var(--border-default)] bg-[var(--border-default)] sm:grid-cols-3">
            {EXPORT_FORMATS.map((id, i) => {
              const Icon = FORMAT_ICONS[id]
              return (
                <li key={id} className="flex items-center gap-3 bg-[var(--bg-primary)] px-3 py-2.5">
                  <Icon aria-hidden className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-small font-medium text-[var(--text-primary)]">
                      {t(`future.publish.format.${id}.name`)}
                    </span>
                    <span className="block truncate text-caption text-[var(--text-tertiary)]">
                      {t(`future.publish.format.${id}.hint`)}
                    </span>
                  </span>
                  <Tick on={beat >= 2} delay={0.3 + i * 0.3} />
                  <span className="sr-only">{t('future.publish.ready')}</span>
                </li>
              )
            })}
          </ul>
        </Group>
      </Reveal>

      <Reveal at={3}>
        <dl
          data-testid="future-summary"
          className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[var(--border-default)] pt-4 md:grid-cols-4"
        >
          {summary.map((s) => (
            <div key={s.id} data-summary={s.id}>
              <dd className="type-figure text-[32px] leading-10 text-[var(--text-primary)]">
                <CountUp value={s.value} format={whole} active={beat >= 3} seconds={1.4} />
              </dd>
              <dt className="mt-1 text-small text-[var(--text-secondary)]">
                {t(`future.publish.summary.${s.id}`)}
                {s.id === 'days' && (
                  <span className="block text-caption text-[var(--text-tertiary)]">
                    {t('future.publish.summary.daysNote')}
                  </span>
                )}
              </dt>
            </div>
          ))}
        </dl>
      </Reveal>
    </div>
  )
}

/** One page of the report preview, at a paper ratio. */
function Page({ label, cover = false, children }: { label: string; cover?: boolean; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`aspect-[4/5] overflow-hidden rounded-control border border-[var(--border-default)] p-3 shadow-[var(--shadow-card)] ${
        cover ? 'bg-[var(--color-accent-tint)]' : 'bg-[var(--bg-secondary)]'
      }`}
    >
      {children}
    </div>
  )
}

function PageTitle({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-semibold leading-4 text-[var(--text-primary)]">{children}</p>
}
