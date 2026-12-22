import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { Button, EmptyState, Input, Section, Select, Table, TableFrame, Td, Th, Tr, controlClass } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { CN_SSE_TOPICS, cnSseCodeOf, cnSseTopicName, pillarCategory, withCnSseCode } from '../components/cnSseTopics'
import type { TimeHorizon, Topic } from './api'
import { CSRD_TOPIC_UNIVERSE, TOPIC_CATEGORIES, topicLabel } from './model'
import { CnSseSelect, PresetChip, ScoreSelect, TopicVerdict } from './controls'

export interface TopicActions {
  onSave: (tp: Topic, patch: Partial<Topic>) => void
  onCreate: (i: { name: string; category: string; linked?: string[] }) => Promise<unknown>
}

/** Topics in scope, the preset universes to add from, and the scoring grid. */
export default function TopicsTab({
  topics,
  cnSse,
  onSave,
  onCreate,
}: { topics: Topic[]; cnSse: boolean } & TopicActions) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const presets = CSRD_TOPIC_UNIVERSE.filter((p) => !topics.some((tp) => tp.topic_name === p.name))
  const cnPresets = cnSse
    ? CN_SSE_TOPICS.filter(
        (c) =>
          !topics.some((tp) => tp.topic_name === cnSseTopicName(c.code) || cnSseCodeOf(tp.linked_gri_codes) === c.code),
      )
    : []

  return (
    <div className="space-y-10">
      {(cnPresets.length > 0 || presets.length > 0) && (
        <Section title={t('materiality.universeTitle')}>
          <div className="space-y-4">
            {cnPresets.length > 0 && (
              <PresetGroup caption={t('materiality.cnsse.universe')}>
                {cnPresets.map((c) => (
                  <PresetChip
                    key={c.code}
                    label={t(`materiality.cnsse.topics.${c.code}`)}
                    onAdd={() =>
                      onCreate({
                        name: cnSseTopicName(c.code),
                        category: pillarCategory[c.pillar],
                        linked: [`CNSSE-${c.code}`],
                      })
                    }
                  />
                ))}
              </PresetGroup>
            )}
            {presets.length > 0 && (
              <PresetGroup caption={t('materiality.universe')}>
                {presets.map((p) => (
                  <PresetChip
                    key={p.name}
                    label={topicLabel(p.name, t)}
                    onAdd={() => onCreate({ name: p.name, category: p.category })}
                  />
                ))}
              </PresetGroup>
            )}
          </div>
        </Section>
      )}

      <Section
        title={t('materiality.topicsCount', { count: topics.length })}
        description={t('materiality.scoringHint')}
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={adding ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            onClick={() => setAdding((s) => !s)}
          >
            {adding ? t('common.cancel') : t('materiality.customTopic')}
          </Button>
        }
      >
        <AnimatePresence initial={false}>
          {adding && (
            <motion.div {...collapseMotion} className="overflow-hidden">
              <CustomTopicForm onCreate={onCreate} onDone={() => setAdding(false)} />
            </motion.div>
          )}
        </AnimatePresence>
        <TableFrame>
          {topics.length === 0 ? (
            <EmptyState
              art="materiality"
              title={t('materiality.empty.title')}
              body={cnSse ? t('materiality.empty.bodyCn') : t('materiality.empty.body')}
              density="compact"
            />
          ) : (
            <Table className="min-w-[820px]">
              <thead>
                <tr>
                  <Th>{t('materiality.col.topic')}</Th>
                  {cnSse && <Th>{t('materiality.col.cnsse')}</Th>}
                  <Th className="text-center">{t('materiality.col.financial')}</Th>
                  <Th className="text-center">{t('materiality.col.impact')}</Th>
                  <Th className="text-center">{t('materiality.col.likelihood')}</Th>
                  <Th className="text-center">{t('materiality.col.severity')}</Th>
                  <Th className="text-center">{t('materiality.col.horizon')}</Th>
                  <Th>{t('materiality.col.material')}</Th>
                </tr>
              </thead>
              <tbody>
                {topics.map((tp) => (
                  <TopicRow key={tp.id} tp={tp} cnSse={cnSse} onSave={onSave} />
                ))}
              </tbody>
            </Table>
          )}
        </TableFrame>
      </Section>
    </div>
  )
}

function PresetGroup({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-caption text-[var(--text-tertiary)]">{caption}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function TopicRow({ tp, cnSse, onSave }: { tp: Topic; cnSse: boolean; onSave: TopicActions['onSave'] }) {
  const { t } = useTranslation()
  const label = topicLabel(tp.topic_name, t)
  return (
    <Tr>
      <Td>
        <div className="font-medium text-[var(--text-primary)]">{label}</div>
        <div className="text-caption text-[var(--text-tertiary)]">
          {tp.topic_category
            ? t(`materiality.category.${tp.topic_category}`, { defaultValue: tp.topic_category })
            : '—'}
        </div>
      </Td>
      {cnSse && (
        <Td>
          <CnSseSelect
            value={cnSseCodeOf(tp.linked_gri_codes)}
            label={t('materiality.aria.cnsse', { topic: label })}
            onChange={(c) => onSave(tp, { linked_gri_codes: withCnSseCode(tp.linked_gri_codes, c) })}
          />
        </Td>
      )}
      <Td>
        <ScoreSelect
          value={tp.financial_score}
          onChange={(v) => onSave(tp, { financial_score: v })}
          label={t('materiality.aria.financial', { topic: label })}
        />
      </Td>
      <Td>
        <ScoreSelect
          value={tp.impact_score}
          onChange={(v) => onSave(tp, { impact_score: v })}
          label={t('materiality.aria.impact', { topic: label })}
        />
      </Td>
      <Td>
        <ScoreSelect
          value={tp.likelihood}
          onChange={(v) => onSave(tp, { likelihood: v })}
          label={t('materiality.aria.likelihood', { topic: label })}
        />
      </Td>
      <Td>
        <ScoreSelect
          value={tp.severity}
          onChange={(v) => onSave(tp, { severity: v })}
          label={t('materiality.aria.severity', { topic: label })}
        />
      </Td>
      <Td>
        <div className="mx-auto w-24">
          <select
            aria-label={t('materiality.aria.horizon', { topic: label })}
            value={tp.time_horizon ?? ''}
            onChange={(e) => onSave(tp, { time_horizon: (e.target.value || null) as TimeHorizon | null })}
            className={controlClass({ size: 'sm' })}
          >
            <option value="">—</option>
            <option value="short">{t('materiality.horizon.short')}</option>
            <option value="medium">{t('materiality.horizon.medium')}</option>
            <option value="long">{t('materiality.horizon.long')}</option>
          </select>
        </div>
      </Td>
      <Td>
        <TopicVerdict tp={tp} />
      </Td>
    </Tr>
  )
}

function CustomTopicForm({ onCreate, onDone }: { onCreate: TopicActions['onCreate']; onDone: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>('Environmental')
  const [busy, setBusy] = useState(false)

  const submit = () => {
    if (!name.trim()) return
    setBusy(true)
    onCreate({ name: name.trim(), category })
      .then(() => {
        setName('')
        onDone()
      })
      .catch(() => undefined)
      .finally(() => setBusy(false))
  }

  return (
    <form
      className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Input
        id="material-topic-name"
        autoFocus
        label={t('materiality.topicName')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="flex-1"
      />
      <Select
        id="material-topic-category"
        label={t('materiality.topicCategory')}
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        options={TOPIC_CATEGORIES.map((c) => ({ value: c, label: t(`materiality.category.${c}`) }))}
        className="sm:w-48"
      />
      <Button type="submit" loading={busy} disabled={!name.trim()}>
        {t('materiality.addTopic')}
      </Button>
    </form>
  )
}
