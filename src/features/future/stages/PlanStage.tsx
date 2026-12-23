import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { useFmt } from '../../../lib/fmt'
import { FRAMEWORK_OPTIONS, MATERIAL_TOPICS, OWNERS } from '../mock'
import { CountUp, Group, Reveal, Tick, Working } from '../parts'
import { EASE, useStage } from '../stage'
import { dueDate } from './format'

/**
 * Plan: the agent reads the chosen frameworks, maps what they ask for onto
 * one set of data points, shortlists the material topics and hands each one
 * to an owner with a date.
 */
export default function PlanStage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { beat, config, totals, instant } = useStage()
  const whole = (n: number) => f.number(Math.round(n), { precision: 0 })
  const chosen = FRAMEWORK_OPTIONS.filter((o) => config.frameworks.includes(o.id))
  const focus = config.focus.trim()

  return (
    <div className="grid gap-x-10 gap-y-7 md:grid-cols-2">
      <div className="space-y-7">
        <Reveal at={0}>
          <Group label={t('future.plan.frameworks')}>
            <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {chosen.map((o) => (
                <li key={o.id} className="flex h-10 items-center gap-3 text-small">
                  {beat >= 1 ? <Tick on /> : <Working />}
                  <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">
                    {t(`future.frameworks.${o.id}.code`)}
                  </span>
                  <span className="tabular-nums text-[var(--text-tertiary)]">
                    {t('future.plan.disclosures', { n: whole(o.disclosures) })}
                  </span>
                </li>
              ))}
            </ul>
          </Group>
        </Reveal>

        <Reveal at={1}>
          <Group label={t('future.plan.mapping')}>
            <dl className="grid grid-cols-3 gap-4">
              {(
                [
                  ['required', totals.disclosures],
                  ['metrics', totals.metrics],
                  ['reused', totals.reused],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dd className="type-figure text-[var(--text-primary)]">
                    <CountUp value={v} format={whole} active={beat >= 1} />
                  </dd>
                  <dt className="mt-1 text-caption text-[var(--text-tertiary)]">{t(`future.plan.${k}`)}</dt>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-small text-[var(--text-secondary)]">
              {t('future.plan.mappingNote', { n: whole(totals.reused) })}
            </p>
          </Group>
        </Reveal>
      </div>

      <Reveal at={2}>
        <Group label={t('future.plan.materiality')}>
          <div className="flex flex-col gap-5 sm:flex-row md:flex-col xl:flex-row">
            <Matrix shown={beat >= 2} instant={instant} />
            <ol className="min-w-0 flex-1 space-y-1.5 text-small">
              {MATERIAL_TOPICS.map((topic, i) => (
                <li key={topic.id} className="flex items-baseline gap-2.5">
                  <span className="w-4 flex-shrink-0 text-right text-caption tabular-nums text-[var(--text-tertiary)]">
                    {i + 1}
                  </span>
                  <span className="text-[var(--text-primary)]">{t(`future.mock.topics.${topic.id}`)}</span>
                </li>
              ))}
            </ol>
          </div>
          {focus && (
            <div className="ai-mark mt-4" data-density="compact" data-testid="future-priority">
              <p className="text-caption font-medium text-[var(--color-accent)]">{t('future.plan.priority')}</p>
              <p className="mt-0.5 break-words text-small text-[var(--text-primary)]">{focus}</p>
              <p className="mt-0.5 text-caption text-[var(--text-secondary)]">{t('future.plan.priorityNote')}</p>
            </div>
          )}
        </Group>
      </Reveal>

      <Reveal at={3} className="md:col-span-2">
        <Group label={t('future.plan.owners')}>
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-left text-caption text-[var(--text-tertiary)]">
                <th scope="col" className="h-8 font-medium">
                  {t('future.plan.colTopic')}
                </th>
                <th scope="col" className="h-8 font-medium">
                  {t('future.plan.colOwner')}
                </th>
                <th scope="col" className="h-8 text-right font-medium">
                  {t('future.plan.colDue')}
                </th>
                <th scope="col" className="h-8 w-8">
                  <span className="sr-only">{t('future.plan.assigned')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {OWNERS.map((row) => (
                <tr key={row.topic} className="border-b border-[var(--border-subtle)]">
                  <td className="h-9 pr-3 text-[var(--text-primary)]">{t(`future.mock.topics.${row.topic}`)}</td>
                  <td className="pr-3 text-[var(--text-secondary)]">
                    {t(`future.mock.people.${row.owner}.name`)}
                    <span className="hidden text-[var(--text-tertiary)] sm:inline">
                      {' · '}
                      {t(`future.mock.people.${row.owner}.role`)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums text-[var(--text-secondary)]">
                    {dueDate(config.year + 1, row.due, i18n.language)}
                  </td>
                  <td className="text-right">
                    <span className="inline-flex justify-end align-middle">
                      <Tick on={beat >= 4} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Group>
      </Reveal>
    </div>
  )
}

const SIZE = 148
const PAD = 14

/** The materiality matrix: six topics placed by financial (x) and impact (y) materiality. */
function Matrix({ shown, instant }: { shown: boolean; instant: boolean }) {
  const { t } = useTranslation()
  const at = (v: number) => PAD + ((v - 40) / 60) * (SIZE - PAD * 2)
  return (
    <figure className="m-0 flex-shrink-0">
      <svg
        role="img"
        aria-label={t('future.plan.matrixAria')}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width={SIZE}
        height={SIZE}
        className="rounded-control border border-[var(--border-default)] bg-[var(--bg-secondary)]"
      >
        <line x1={SIZE / 2} y1="0" x2={SIZE / 2} y2={SIZE} stroke="var(--border-default)" strokeDasharray="2 3" />
        <line x1="0" y1={SIZE / 2} x2={SIZE} y2={SIZE / 2} stroke="var(--border-default)" strokeDasharray="2 3" />
        {MATERIAL_TOPICS.map((topic, i) => (
          <motion.g
            key={topic.id}
            initial={false}
            animate={{ opacity: shown ? 1 : 0 }}
            transition={instant ? { duration: 0 } : { duration: 0.3, ease: EASE, delay: shown ? 0.25 + i * 0.07 : 0 }}
          >
            <circle
              cx={at(topic.financial)}
              cy={SIZE - at(topic.impact)}
              r="8"
              fill={i === 0 ? 'var(--color-accent)' : 'var(--bg-primary)'}
              stroke={i === 0 ? 'var(--color-accent)' : 'var(--border-strong)'}
            />
            <text
              x={at(topic.financial)}
              y={SIZE - at(topic.impact) + 3.5}
              textAnchor="middle"
              fontSize="10"
              fontWeight="500"
              fill={i === 0 ? 'var(--bg-primary)' : 'var(--text-secondary)'}
            >
              {i + 1}
            </text>
          </motion.g>
        ))}
      </svg>
      <figcaption className="mt-1.5 flex justify-between text-[11px] leading-4 text-[var(--text-tertiary)]">
        <span>{t('future.plan.axisFinancial')} →</span>
        <span>↑ {t('future.plan.axisImpact')}</span>
      </figcaption>
    </figure>
  )
}
