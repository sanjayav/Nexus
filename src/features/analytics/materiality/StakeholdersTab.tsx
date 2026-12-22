import { useTranslation } from 'react-i18next'
import { EmptyState, Table, TableFrame, Td, Th, Tr, notify } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import type { StakeholderRating, Topic } from './api'
import { STAKEHOLDER_GROUPS, latestRating, topicLabel } from './model'
import { useRateStakeholder } from './queries'
import { ScoreSelect } from './controls'

/** Stakeholder concern (1–5) per topic and group; finalise averages it into the impact score when unscored. */
export default function StakeholdersTab({
  topics,
  ratings,
  canEdit,
}: {
  topics: Topic[]
  ratings: StakeholderRating[]
  canEdit: boolean
}) {
  const { t } = useTranslation()
  const rate = useRateStakeholder()

  const setRating = (topicId: string, group: string, rating: number) => {
    rate.mutate(
      { topic_id: topicId, stakeholder_group: group, concern_rating: rating },
      { onError: (e) => notify.error(t('materiality.errors.saveTitle'), { description: errorMessage(e) }) },
    )
  }

  return (
    <TableFrame footer={<span>{t('materiality.stakeholderHint')}</span>}>
      {topics.length === 0 ? (
        <EmptyState art="materiality" title={t('materiality.noTopicsToRate')} density="compact" />
      ) : (
        <Table className="min-w-[760px]">
          <thead>
            <tr>
              <Th>{t('materiality.col.topic')}</Th>
              {STAKEHOLDER_GROUPS.map((g) => (
                <Th key={g} className="text-center">
                  {t(`materiality.stakeholders.${g}`)}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {topics.map((tp) => {
              const label = topicLabel(tp.topic_name, t)
              return (
                <Tr key={tp.id}>
                  <Td className="font-medium">{label}</Td>
                  {STAKEHOLDER_GROUPS.map((g) => (
                    <Td key={g}>
                      <ScoreSelect
                        label={t('materiality.aria.concern', {
                          topic: label,
                          group: t(`materiality.stakeholders.${g}`),
                        })}
                        value={latestRating(ratings, tp.id, g)}
                        disabled={!canEdit || rate.isPending}
                        onChange={(v) => {
                          if (v != null) setRating(tp.id, g, v)
                        }}
                      />
                    </Td>
                  ))}
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
