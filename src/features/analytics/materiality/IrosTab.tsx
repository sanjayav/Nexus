import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import { Button, EmptyState, StatusPill, controlClass, notify } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { errorMessage } from '../../../lib/http/client'
import type { Iro, IroType, TimeHorizon, Topic } from './api'
import { topicLabel } from './model'
import { useAddIro } from './queries'
import { ScoreSelect } from './controls'

const IRO_TONE = { risk: 'warning', opportunity: 'success', impact: 'info' } as const

/** Impacts, risks and opportunities per topic — an accordion of topics, each with its IROs and an add form. */
export default function IrosTab({ topics, iros, canEdit }: { topics: Topic[]; iros: Iro[]; canEdit: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  if (topics.length === 0) {
    return (
      <div className="surface-paper">
        <EmptyState art="materiality" title={t('materiality.iros.addTopicsFirst')} density="compact" />
      </div>
    )
  }
  return (
    <ul className="surface-paper divide-y divide-[var(--border-subtle)] overflow-hidden">
      {topics.map((tp) => {
        const mine = iros.filter((i) => i.topic_id === tp.id)
        const isOpen = open === tp.id
        return (
          <li key={tp.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : tp.id)}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)]"
            >
              <span className="text-small font-medium text-[var(--text-primary)]">{topicLabel(tp.topic_name, t)}</span>
              <span className="flex items-center gap-2 text-caption tabular-nums text-[var(--text-tertiary)]">
                {t('materiality.iros.count', { count: mine.length })}
                <ChevronRight
                  className={`h-4 w-4 transition-transform duration-fast ${isOpen ? 'rotate-90' : ''}`}
                  aria-hidden
                />
              </span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div {...collapseMotion}>
                  <div className="space-y-2 px-4 pb-4">
                    {mine.map((i) => (
                      <div
                        key={i.id}
                        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3"
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
                          <StatusPill tone={IRO_TONE[i.type]} size="sm">
                            {t(`materiality.iroType.${i.type}`, { defaultValue: i.type })}
                          </StatusPill>
                          <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
                            {t('materiality.iros.meta', {
                              sev: i.severity ?? '—',
                              lik: i.likelihood ?? '—',
                              horizon: i.time_horizon
                                ? t(`materiality.horizon.${i.time_horizon}`, { defaultValue: i.time_horizon })
                                : '—',
                            })}
                          </span>
                        </div>
                        <p className="text-small text-[var(--text-primary)]">{i.description}</p>
                      </div>
                    ))}
                    {canEdit && <IroForm topicId={tp.id} />}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        )
      })}
    </ul>
  )
}

function IroForm({ topicId }: { topicId: string }) {
  const { t } = useTranslation()
  const add = useAddIro()
  const [type, setType] = useState<IroType>('impact')
  const [description, setDescription] = useState('')
  const [severity, setSeverity] = useState(3)
  const [likelihood, setLikelihood] = useState(3)
  const [horizon, setHorizon] = useState<TimeHorizon>('medium')

  const submit = () => {
    if (!description.trim()) return
    add.mutate(
      { topic_id: topicId, type, description: description.trim(), severity, likelihood, time_horizon: horizon },
      {
        onSuccess: () => {
          setDescription('')
          notify.success(t('materiality.toast.iroAdded'))
        },
        onError: (e) => notify.error(t('materiality.errors.iroTitle'), { description: errorMessage(e) }),
      },
    )
  }

  return (
    <form
      className="grid grid-cols-2 items-center gap-2 pt-1 sm:grid-cols-[140px_minmax(0,1fr)_64px_64px_120px_auto]"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <select
        aria-label={t('materiality.iros.typeAria')}
        value={type}
        onChange={(e) => setType(e.target.value as IroType)}
        className={controlClass({ size: 'sm' })}
      >
        <option value="impact">{t('materiality.iroType.impact')}</option>
        <option value="risk">{t('materiality.iroType.risk')}</option>
        <option value="opportunity">{t('materiality.iroType.opportunity')}</option>
      </select>
      <input
        aria-label={t('materiality.iros.descAria')}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t('materiality.iros.description')}
        className={`${controlClass({ size: 'sm' })} col-span-2 sm:col-span-1`}
      />
      <ScoreSelect value={severity} onChange={(v) => setSeverity(v ?? 3)} label={t('materiality.col.severity')} />
      <ScoreSelect value={likelihood} onChange={(v) => setLikelihood(v ?? 3)} label={t('materiality.col.likelihood')} />
      <select
        aria-label={t('materiality.iros.horizonAria')}
        value={horizon}
        onChange={(e) => setHorizon(e.target.value as TimeHorizon)}
        className={controlClass({ size: 'sm' })}
      >
        <option value="short">{t('materiality.horizon.short')}</option>
        <option value="medium">{t('materiality.horizon.medium')}</option>
        <option value="long">{t('materiality.horizon.long')}</option>
      </select>
      <Button type="submit" size="sm" loading={add.isPending} disabled={!description.trim()}>
        {t('materiality.iros.add')}
      </Button>
    </form>
  )
}
