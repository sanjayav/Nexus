import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SegmentedControl, Section, StatusPill, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import ChartFrame from '../../../ui/ChartFrame'
import MaterialityMatrix, { type MatrixPoint } from '../components/MaterialityMatrix'
import { CN_SSE_TOPICS, cnSseCodeOf, isCnSsePresetName } from '../components/cnSseTopics'
import type { Topic } from './api'
import { cnTopicScores, isMaterial, isScored, topicLabel, verdictOf, VERDICT_TONE } from './model'
import { TopicVerdict } from './controls'

type View = 'topics' | 'cnsse'

/**
 * The double-materiality scatter (financial → x, impact → y, threshold lines
 * and labelled quadrants) and, under it, the same points as a table — the
 * accessible reading of the chart and the verdict list auditors ask for.
 */
export default function MatrixTab({
  topics,
  threshold,
  cnSse,
}: {
  topics: Topic[]
  threshold: number
  cnSse: boolean
}) {
  const { t } = useTranslation()
  const [view, setView] = useState<View>(cnSse ? 'cnsse' : 'topics')
  const [selected, setSelected] = useState<string | null>(null)

  const topicPoints = useMemo<MatrixPoint[]>(
    () =>
      topics.filter(isScored).map((tp) => {
        const code = cnSseCodeOf(tp.linked_gri_codes)
        return {
          id: tp.id,
          label: topicLabel(tp.topic_name, t),
          x: tp.financial_score ?? 0,
          y: tp.impact_score ?? 0,
          material: isMaterial(tp) ? true : tp.dma_status === 'not_material' ? false : null,
          sub: code && !isCnSsePresetName(tp.topic_name) ? t(`materiality.cnsse.topics.${code}`) : undefined,
        }
      }),
    [topics, t],
  )

  const cnRows = useMemo(() => CN_SSE_TOPICS.map((c) => ({ c, s: cnTopicScores(topics, c.code) })), [topics])
  const cnPoints = useMemo<MatrixPoint[]>(
    () =>
      cnRows.flatMap(({ c, s }) =>
        s.f == null || s.i == null
          ? []
          : [
              {
                id: c.code,
                label: t(`materiality.cnsse.topics.${c.code}`),
                x: s.f,
                y: s.i,
                material: verdictOf(s.f, s.i, threshold) !== 'not',
                sub: t(`materiality.cnsse.pillars.${c.pillar}`),
              },
            ],
      ),
    [cnRows, threshold, t],
  )
  const points = view === 'cnsse' ? cnPoints : topicPoints

  return (
    <div className="space-y-10">
      <ChartFrame
        title={t('materiality.matrix.title')}
        subtitle={t('materiality.matrix.threshold', { threshold: threshold.toFixed(1) })}
        height={460}
        empty={points.length === 0}
        emptyTitle={t('materiality.matrix.emptyTitle')}
        emptyBody={t('materiality.matrix.emptyBody')}
        actions={
          cnSse ? (
            <SegmentedControl
              size="sm"
              aria-label={t('materiality.matrix.viewAria')}
              value={view}
              onChange={(v) => {
                setView(v)
                setSelected(null)
              }}
              options={[
                { value: 'cnsse', label: t('materiality.matrix.view.cnsse') },
                { value: 'topics', label: t('materiality.matrix.view.topics') },
              ]}
            />
          ) : undefined
        }
        legend={[
          { label: t('materiality.matrix.legendMaterial'), color: 'var(--chart-s1)' },
          { label: t('materiality.matrix.legendPending'), color: 'var(--chart-s3)' },
          { label: t('materiality.matrix.legendThreshold'), color: 'var(--chart-target)', dashed: true },
        ]}
      >
        <MaterialityMatrix
          key={view}
          points={points}
          threshold={threshold}
          onSelect={setSelected}
          selectedId={selected}
        />
      </ChartFrame>

      <Section title={t('materiality.matrix.verdict')} description={t('materiality.matrix.verdictHint')}>
        <TableFrame>
          <Table className="min-w-[560px]">
            <thead>
              <tr>
                <Th>{t('materiality.col.topic')}</Th>
                <Th numeric>{t('materiality.col.financial')}</Th>
                <Th numeric>{t('materiality.col.impact')}</Th>
                <Th>{t('materiality.matrix.verdict')}</Th>
              </tr>
            </thead>
            <tbody>
              {view === 'cnsse'
                ? cnRows.map(({ c, s }) => {
                    const v = verdictOf(s.f, s.i, threshold)
                    return (
                      <Tr key={c.code} selected={selected === c.code}>
                        <Td>
                          <div className="font-medium">{t(`materiality.cnsse.topics.${c.code}`)}</div>
                          <div className="text-caption text-[var(--text-tertiary)]">
                            {t(`materiality.cnsse.pillars.${c.pillar}`)}
                          </div>
                        </Td>
                        <Td numeric>{s.f ?? '—'}</Td>
                        <Td numeric>{s.i ?? '—'}</Td>
                        <Td>
                          {s.mapped.length ? (
                            <StatusPill tone={VERDICT_TONE[v]} size="sm" dot={v === 'double'}>
                              {t(`materiality.verdict.${v}`)}
                            </StatusPill>
                          ) : (
                            <span className="text-caption text-[var(--text-tertiary)]">
                              {t('materiality.cnsse.notInScope')}
                            </span>
                          )}
                        </Td>
                      </Tr>
                    )
                  })
                : topics.map((tp) => (
                    <Tr key={tp.id} selected={selected === tp.id}>
                      <Td className="font-medium">{topicLabel(tp.topic_name, t)}</Td>
                      <Td numeric>{tp.financial_score ?? '—'}</Td>
                      <Td numeric>{tp.impact_score ?? '—'}</Td>
                      <Td>
                        <TopicVerdict tp={tp} />
                      </Td>
                    </Tr>
                  ))}
            </tbody>
          </Table>
        </TableFrame>
      </Section>
    </div>
  )
}
