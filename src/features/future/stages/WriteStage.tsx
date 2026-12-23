import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { SegmentedControl } from '../../../ui'
import { localeFor, useFmt } from '../../../lib/fmt'
import {
  CITATIONS,
  EMISSIONS_TOTAL,
  EMISSIONS_TREND,
  KPIS,
  SOLAR_MWH,
  emissionsChangePct,
  energyChangePct,
  initialDocLanguage,
  solarSharePct,
  type DocLanguage,
} from '../mock'
import { STAGE_BEATS } from '../run'
import { Group, Reveal, StreamText, Tick } from '../parts'
import { EASE, useStage } from '../stage'

const P1_MS = STAGE_BEATS.write[1] * 0.82
const P2_MS = STAGE_BEATS.write[3] * 0.82

/**
 * Write: the chapter drafts itself from approved figures. Paragraphs stream
 * in, each number carries a citation to the value it came from, the chart is
 * drawn from the same values, and the draft can be read in either language.
 */
export default function WriteStage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { beat, config, instant } = useStage()
  const [lang, setLang] = useState<DocLanguage>(() => initialDocLanguage(config, i18n.language))
  const [switched, setSwitched] = useState(false)

  const locale = localeFor(lang)
  const whole = (n: number) => f.number(Math.round(n), { precision: 0, locale })
  const one = (n: number) => f.number(Math.abs(n), { precision: 1, locale })
  const kpi = (id: string) => KPIS.find((k) => k.id === id)?.current ?? 0
  const vars = {
    year: config.year,
    prev: config.year - 1,
    total: whole(EMISSIONS_TOTAL),
    pct: one(emissionsChangePct),
    scope1: whole(kpi('scope1')),
    scope2: whole(kpi('scope2')),
    energy: whole(kpi('energy')),
    energyPct: one(energyChangePct),
    solar: whole(SOLAR_MWH),
    solarPct: one(solarSharePct),
  }
  const doc = (key: string) => t(`future.document.${lang}.${key}`, { ...vars, postProcess: [] })
  const cite = (n: number) => (
    <sup
      title={t('future.write.citation', { n })}
      className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-[var(--color-accent-tint)] px-1 align-[0.15em] font-sans text-[10px] font-medium leading-none text-[var(--color-accent)]"
    >
      {n}
    </sup>
  )
  const outline = t('future.write.outlineItems', { returnObjects: true }) as string[]

  return (
    <div className="grid gap-x-8 gap-y-7 md:grid-cols-[minmax(0,1fr)_216px]">
      <article
        lang={lang === 'zh' ? 'zh-CN' : 'en'}
        data-testid="future-draft"
        data-doc-language={lang}
        className="min-w-0"
      >
        <Reveal at={0}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="ai-mark-label" lang={i18n.language.startsWith('zh') ? 'zh-CN' : 'en'}>
              {t('aiReport.label.generated')}
            </span>
            <SegmentedControl<DocLanguage>
              size="sm"
              aria-label={t('future.write.docLanguage')}
              value={lang}
              onChange={(next) => {
                setLang(next)
                setSwitched(true)
              }}
              options={[
                { value: 'en', label: t('future.write.docLanguages.en') },
                { value: 'zh', label: t('future.write.docLanguages.zh') },
              ]}
            />
          </div>
          <h3 className="type-h1 mt-4 text-[var(--text-primary)]">{doc('chapter')}</h3>
        </Reveal>

        <div className="mt-3 max-w-[64ch] space-y-4 border-l-2 border-[var(--color-accent-line)] pl-4 text-body text-[var(--text-primary)]">
          <StreamText text={doc('p1')} active={beat >= 1} ms={P1_MS} citation={cite} still={switched} />
          <Reveal at={2}>
            <EmissionsChart
              title={doc('chart')}
              year={config.year}
              shown={beat >= 2}
              instant={instant}
              format={whole}
              label={t('future.write.chartAria')}
              legend={[t('future.write.legendScope1'), t('future.write.legendScope2')]}
            />
          </Reveal>
          <StreamText text={doc('p2')} active={beat >= 3} ms={P2_MS} citation={cite} still={switched} />
        </div>
      </article>

      <aside className="space-y-6">
        <Reveal at={0}>
          <Group label={t('future.write.outline')}>
            <ol className="space-y-2 text-small">
              {outline.map((item, i) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Tick on={beat >= [2, 4, 4][i]} className="mt-0.5" />
                  <span className="text-[var(--text-primary)]">{item}</span>
                </li>
              ))}
            </ol>
          </Group>
        </Reveal>
        <Group label={t('future.write.sources')}>
          <ol className="space-y-2">
            {CITATIONS.map((c) => (
              <li key={c.n}>
                <Reveal
                  at={c.n === 3 ? 3 : 1}
                  delay={c.n === 3 ? 1.2 : 0.6 + c.n * 0.5}
                  className="flex gap-2.5 text-small"
                >
                  <span className="mt-0.5 inline-flex h-4 min-w-4 flex-shrink-0 items-center justify-center rounded-[4px] bg-[var(--color-accent-tint)] px-1 text-[10px] font-medium leading-none text-[var(--color-accent)]">
                    {c.n}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[var(--text-primary)]">{t(`future.write.source.${c.kpi}`)}</span>
                    <span className="block text-caption tabular-nums text-[var(--text-tertiary)]">
                      {f.number(c.value, { precision: 0 })} {c.unit} · {t('future.write.approvedValue')}
                    </span>
                  </span>
                </Reveal>
              </li>
            ))}
          </ol>
        </Group>
      </aside>
    </div>
  )
}

const CHART_H = 96
const CHART_MAX = 320_000

function EmissionsChart({
  title,
  year,
  shown,
  instant,
  format,
  label,
  legend,
}: {
  title: string
  year: number
  shown: boolean
  instant: boolean
  format: (n: number) => string
  label: string
  legend: [string, string]
}) {
  return (
    <figure className="m-0 font-sans">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-caption">
        <span className="font-medium text-[var(--text-primary)]">{title}</span>
        <span className="flex items-center gap-3 text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-[2px] bg-[var(--color-accent)]" />
            {legend[0]}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-[2px] bg-[var(--text-tertiary)]" />
            {legend[1]}
          </span>
        </span>
      </figcaption>
      <div
        role="img"
        aria-label={label}
        className="mt-3 grid grid-cols-4 items-end gap-4 border-b border-[var(--border-default)]"
      >
        {EMISSIONS_TREND.map((d, i) => {
          const total = d.scope1 + d.scope2
          const h = (total / CHART_MAX) * CHART_H
          const latest = d.offset === 0
          return (
            <div key={d.offset} className="flex flex-col items-center">
              <span
                className={`mb-1 text-[11px] leading-4 tabular-nums ${latest ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
              >
                {format(total)}
              </span>
              <motion.div
                className="flex w-full max-w-[56px] origin-bottom flex-col overflow-hidden rounded-t-[3px]"
                style={{ height: h, opacity: latest ? 1 : 0.55 }}
                initial={false}
                animate={{ transform: `scaleY(${shown ? 1 : 0})` }}
                transition={
                  instant ? { duration: 0 } : { duration: 0.7, ease: EASE, delay: shown ? 0.15 + i * 0.12 : 0 }
                }
              >
                <span className="bg-[var(--color-accent)]" style={{ height: `${(d.scope1 / total) * 100}%` }} />
                <span className="flex-1 bg-[var(--text-tertiary)]" />
              </motion.div>
            </div>
          )
        })}
      </div>
      <div
        aria-hidden
        className="mt-1 grid grid-cols-4 gap-4 text-center text-[11px] leading-4 tabular-nums text-[var(--text-tertiary)]"
      >
        {EMISSIONS_TREND.map((d) => (
          <span key={d.offset}>{year + d.offset}</span>
        ))}
      </div>
    </figure>
  )
}
