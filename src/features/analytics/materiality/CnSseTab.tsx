import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { controlClass, IconButton, StatusPill } from '../../../ui'
import {
  CN_SSE_PILLARS,
  CN_SSE_TOPICS,
  cnSseCodeOf,
  cnSseTopicName,
  pillarCategory,
  withCnSseCode,
  type CnSsePillar,
} from '../components/cnSseTopics'
import type { Topic } from './api'
import { cnTopicScores, topicLabel, verdictOf, VERDICT_TONE } from './model'
import { PresetChip } from './controls'
import type { TopicActions } from './TopicsTab'

/**
 * The 21 exchange topics, one column per pillar, with the assessment topics
 * mapped to each and the resulting double-materiality verdict.
 */
export default function CnSseTab({
  topics,
  threshold,
  onSave,
  onCreate,
}: { topics: Topic[]; threshold: number } & TopicActions) {
  const { t } = useTranslation()
  const unmapped = topics.filter((tp) => !cnSseCodeOf(tp.linked_gri_codes))
  return (
    <div className="space-y-4">
      <p className="max-w-[72ch] text-small text-[var(--text-secondary)]">
        {t('materiality.cnsse.intro', { threshold })}
      </p>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        {CN_SSE_PILLARS.map((p: CnSsePillar) => {
          const list = CN_SSE_TOPICS.filter((c) => c.pillar === p)
          return (
            <section key={p} className="surface-paper overflow-hidden" aria-labelledby={`cnsse-${p}`}>
              <header className="flex items-baseline justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
                <h3 id={`cnsse-${p}`} className="type-h3 text-[var(--text-primary)]">
                  {t(`materiality.cnsse.pillars.${p}`)}
                </h3>
                <span className="text-caption text-[var(--text-tertiary)]">
                  {t('materiality.cnsse.pillarCount', { count: list.length })}
                </span>
              </header>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {list.map((c) => {
                  const s = cnTopicScores(topics, c.code)
                  const v = verdictOf(s.f, s.i, threshold)
                  const name = t(`materiality.cnsse.topics.${c.code}`)
                  return (
                    <li key={c.code} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-small font-medium text-[var(--text-primary)]">{name}</div>
                          <div className="mt-0.5 text-caption tabular-nums text-[var(--text-tertiary)]">
                            {s.mapped.length === 0
                              ? t('materiality.cnsse.notInScope')
                              : t('materiality.cnsse.scores', { f: s.f ?? '—', i: s.i ?? '—' })}
                          </div>
                        </div>
                        {s.mapped.length > 0 && (
                          <StatusPill tone={VERDICT_TONE[v]} size="sm" dot={v === 'double'}>
                            {t(`materiality.verdict.${v}`)}
                          </StatusPill>
                        )}
                      </div>
                      {s.mapped.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {s.mapped.map((tp) => {
                            const label = topicLabel(tp.topic_name, t)
                            return (
                              <span
                                key={tp.id}
                                className="inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-[var(--bg-secondary)] pl-2.5 pr-1 text-caption text-[var(--text-secondary)]"
                              >
                                <span className="truncate">{label}</span>
                                <IconButton
                                  size="xs"
                                  className="!rounded-full"
                                  label={t('materiality.cnsse.unmap', { topic: label })}
                                  icon={<X aria-hidden />}
                                  onClick={() =>
                                    onSave(tp, { linked_gri_codes: withCnSseCode(tp.linked_gri_codes, null) })
                                  }
                                />
                              </span>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <PresetChip
                            label={t('materiality.cnsse.addToScope')}
                            onAdd={() =>
                              onCreate({
                                name: cnSseTopicName(c.code),
                                category: pillarCategory[p],
                                linked: [`CNSSE-${c.code}`],
                              })
                            }
                          />
                          {unmapped.length > 0 && (
                            <select
                              aria-label={t('materiality.cnsse.mapExistingAria', { topic: name })}
                              value=""
                              onChange={(e) => {
                                const tp = topics.find((x) => x.id === e.target.value)
                                if (tp) onSave(tp, { linked_gri_codes: withCnSseCode(tp.linked_gri_codes, c.code) })
                              }}
                              className={`${controlClass({ size: 'sm' })} max-w-[200px]`}
                            >
                              <option value="">{t('materiality.cnsse.mapExisting')}</option>
                              {unmapped.map((tp) => (
                                <option key={tp.id} value={tp.id}>
                                  {topicLabel(tp.topic_name, t)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
