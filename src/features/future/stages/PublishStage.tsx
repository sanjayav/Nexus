import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'
import { SealCheck, SegmentedControl } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import {
  EXPORT_FILES,
  FINGERPRINT_SHORT,
  REPORT_PAGES,
  REPORT_VIEWS,
  exportFileName,
  initialDocLanguage,
  publicAddress,
  type DocLanguage,
  type ReportLanguage,
  type ReportView,
} from '../mock'
import { CountUp, Reveal, Tick } from '../parts'
import { useStage } from '../stage'
import ReportPage from './publish/ReportPage'
import './publish/publish.css'

/** Beats of the stage (run.ts): five pages are typeset, then the report is exported, packed, published and summed up. */
const BEAT = { export: 5, filing: 6, publish: 7, done: 8 } as const
const EDITIONS: Record<ReportLanguage, readonly DocLanguage[]> = { zh: ['zh'], en: ['en'], both: ['zh', 'en'] }
type StepState = 'pending' | 'active' | 'done'

/**
 * Publish: the finale. The agent typesets the report page by page in the
 * report's own language, exports it, prepares the filing packs and publishes
 * it against the fingerprint from Sign; the run then adds up what the agent
 * did and what people decided. Once it has settled the pages can be read with
 * the page switch (arrow keys work), and a bilingual report in either edition.
 */
export default function PublishStage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { beat, playing, instant, settled, speed, config, totals } = useStage()
  const whole = (n: number) => f.number(Math.round(n), { precision: 0 })

  const [lang, setLang] = useState<DocLanguage>(() => initialDocLanguage(config, i18n.language))
  // A page or an edition chosen by hand. While the run plays, the choice lasts until the agent moves on.
  const [picked, setPicked] = useState<{ view: ReportView; beat: number } | null>(null)
  const typesetting = REPORT_VIEWS.at(beat)
  const auto: ReportView = typesetting ?? 'cover'
  const byHand = picked !== null && (!playing || picked.beat === beat)
  const view = byHand ? picked.view : auto
  const assemble = !instant && !settled && !byHand && typesetting !== undefined

  // On a phone the report sits below the stage's header: once the run has brought the stage on screen,
  // bring the page being typeset fully into view (a no-op wherever it already is).
  const preview = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!playing) return
    const id = window.setTimeout(() => {
      const el = preview.current
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 500)
    return () => window.clearTimeout(id)
    // Once, when the stage opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stepState = (from: number, until: number): StepState =>
    beat >= until ? 'done' : beat >= from ? 'active' : 'pending'
  const wait = (ms: number): CSSProperties =>
    instant || settled ? {} : ({ '--pub-wait': `${Math.round(ms / speed)}ms` } as CSSProperties)
  const [host, path] = publicAddress(config.year).split('/')
  const editions = EDITIONS[config.language].map((l) => t(`future.languages.${l}`)).join(' + ')

  return (
    <div className="pub-stage space-y-3">
      <div className="pub-layout">
        <div
          ref={preview}
          className="pub-doc min-w-0 scroll-mb-32"
          data-paused={!playing}
          style={{ '--pub-k': speed } as CSSProperties}
          data-testid="future-preview"
        >
          <div className="pub-stack">
            <span aria-hidden className="pub-leaf pub-leaf-2" data-on={beat >= 3} />
            <span aria-hidden className="pub-leaf pub-leaf-1" data-on={beat >= 1} />
            <div
              role="group"
              aria-label={`${t('future.publish.preview')}: ${t(`future.publish.view.${view}`)}`}
              className="pub-page"
            >
              <ReportPage
                key={`${view}-${lang}`}
                view={view}
                lang={lang}
                year={config.year}
                frameworks={config.frameworks}
                disclosures={totals.disclosures}
                assemble={assemble}
              />
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pr-[10px]">
            <SegmentedControl<ReportView>
              size="sm"
              aria-label={t('future.publish.pagesNav')}
              value={view}
              onChange={(next) => setPicked({ view: next, beat })}
              options={REPORT_VIEWS.map((v) => ({ value: v, label: t(`future.publish.view.${v}`) }))}
            />
            {config.language === 'both' && (
              <SegmentedControl<DocLanguage>
                size="sm"
                aria-label={t('future.publish.edition')}
                value={lang}
                onChange={(next) => {
                  setLang(next)
                  setPicked({ view, beat })
                }}
                options={[
                  { value: 'en', label: t('future.write.docLanguages.en') },
                  { value: 'zh', label: t('future.write.docLanguages.zh') },
                ]}
              />
            )}
          </div>
        </div>

        <section aria-label={t('future.publish.delivery')}>
          <ol data-testid="future-delivery">
            <Step
              state={stepState(0, BEAT.export)}
              name={t('future.publish.step.typeset')}
              aside={`${t('future.publish.pages', { n: REPORT_PAGES })} · ${editions}`}
            />

            <Step state={stepState(BEAT.export, BEAT.filing)} at={BEAT.export} name={t('future.publish.step.exported')}>
              <ul className="mt-1 space-y-0.5">
                {EXPORT_FILES.map((file, i) => (
                  <li
                    key={file.id}
                    data-on={beat >= BEAT.export}
                    style={wait(250 + i * 380)}
                    className="pub-plan flex items-baseline justify-between gap-3 text-caption tabular-nums"
                  >
                    <span className="truncate">{exportFileName(config.year, file.suffix)}</span>
                    <span className="pub-plan-extra flex-shrink-0 text-[var(--text-tertiary)]">
                      {f.number(file.mb, { precision: 1 })} MB
                    </span>
                  </li>
                ))}
              </ul>
            </Step>

            <Step state={stepState(BEAT.filing, BEAT.publish)} at={BEAT.filing} name={t('future.publish.step.filing')}>
              <p
                data-on={beat >= BEAT.filing}
                style={{ ...wait(300), textWrap: 'balance' }}
                className="pub-plan mt-0.5 text-caption"
              >
                {config.frameworks.map((id) => t(`future.frameworks.${id}.code`)).join(' · ')}
              </p>
            </Step>

            <Step
              last
              state={stepState(BEAT.publish, BEAT.done)}
              at={BEAT.publish}
              name={t('future.publish.step.published')}
              aside={
                beat >= BEAT.publish ? <span className="font-mono text-[11px]">{FINGERPRINT_SHORT}</span> : undefined
              }
            >
              <Reveal
                at={BEAT.publish}
                delay={0.2}
                className="mt-1.5 rounded-control border border-[var(--color-accent-line)] bg-[var(--color-accent-tint)] px-2.5 py-2 text-caption"
              >
                <p className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                  <Globe
                    aria-hidden
                    className="h-3.5 w-3.5 flex-shrink-0 text-[var(--color-accent)]"
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
                    {host}/<wbr />
                    {path}
                  </span>
                </p>
                <p className="mt-1 flex items-start gap-2 text-[var(--text-secondary)]">
                  <span className="mt-px h-3.5 w-3.5 flex-shrink-0">
                    {beat >= BEAT.publish && <SealCheck size={14} delay={instant || settled ? 0 : 0.7 / speed} />}
                  </span>
                  <span className="min-w-0">{t('future.publish.verified')}</span>
                </p>
              </Reveal>
              <Reveal at={BEAT.publish} delay={0.4} className="mt-1.5 text-caption text-[var(--text-secondary)]">
                {t('future.publish.shared')}
              </Reveal>
            </Step>
          </ol>
        </section>
      </div>

      <Reveal at={BEAT.done} className="scroll-mb-32">
        <div data-testid="future-summary" className="pub-outcomes border-t border-[var(--border-default)] pt-2.5">
          <Outcome label={t('future.publish.summary.agent')} columns={3}>
            <Figure value={totals.disclosures} label={t('future.publish.summary.disclosures')} format={whole} />
            <Figure value={totals.values} label={t('future.publish.summary.values')} format={whole} />
            <Figure value={totals.evidenceLinked} label={t('future.publish.summary.evidence')} format={whole} />
          </Outcome>
          <Outcome label={t('future.publish.summary.people')} columns={2}>
            <Figure value={totals.flagged} label={t('future.publish.summary.decisions')} format={whole} />
            <Figure value={totals.signOffs} label={t('future.publish.summary.signOffs')} format={whole} />
          </Outcome>
          <Outcome label={t('future.publish.summary.daysNote')} columns={1}>
            <Figure value={totals.daysSaved} label={t('future.publish.summary.days')} format={whole} />
          </Outcome>
        </div>
      </Reveal>
    </div>
  )
}

/** One step of the delivery: waiting, running (a turning arc on its ring) or ticked. */
function Step({
  state,
  at,
  name,
  aside,
  last = false,
  children,
}: {
  state: StepState
  /** The beat the step starts on, so a phone scrolls it into view as it runs. */
  at?: number
  name: string
  aside?: ReactNode
  last?: boolean
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const status = state === 'done' ? 'done' : state === 'active' ? 'current' : 'upcoming'
  return (
    <li
      className={`pub-step relative flex scroll-mb-32 gap-3 ${last ? '' : 'pb-3.5'}`}
      data-state={state}
      data-beat={at}
    >
      {!last && <span aria-hidden className="pub-rail" />}
      <span className="relative mt-px h-[18px] w-[18px] flex-shrink-0">
        <Tick on={state === 'done'} size={18} />
        {state === 'active' && (
          <span
            aria-hidden
            className="fr-spin absolute inset-0 rounded-full border-[1.5px] border-transparent border-t-[var(--color-accent)]"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-3 text-small">
          <span
            className={`font-medium transition-colors duration-base ${
              state === 'pending' ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {name}
            <span className="sr-only"> ({t(`future.run.status.${status}`)})</span>
          </span>
          {aside && <span className="text-caption tabular-nums text-[var(--text-tertiary)]">{aside}</span>}
        </p>
        {children}
      </div>
    </li>
  )
}

/** A group of outcome figures: a row of its own columns on a narrow canvas, one flowing strip on a wide one. */
function Outcome({ label, columns, children }: { label: string; columns: 1 | 2 | 3; children: ReactNode }) {
  return (
    <section className="pub-outcome" style={{ '--pub-columns': columns } as CSSProperties}>
      <h3 className="text-caption font-medium text-[var(--text-tertiary)]">{label}</h3>
      <dl>{children}</dl>
    </section>
  )
}

function Figure({ value, label, format }: { value: number; label: string; format: (n: number) => string }) {
  const { beat } = useStage()
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end">
      <dt className="text-caption text-[var(--text-secondary)]">{label}</dt>
      <dd className="type-figure text-[28px] leading-9 text-[var(--text-primary)]">
        <CountUp value={value} format={format} active={beat >= BEAT.done} seconds={1.3} />
      </dd>
    </div>
  )
}
