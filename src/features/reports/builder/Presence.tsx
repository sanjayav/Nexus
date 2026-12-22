import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useOthers, useUpdateMyPresence } from '../../../lib/liveblocks'
import { AvatarStack } from '../../../ui'

/** Others in the report room, and which section each one has open. */
export default function Presence({
  sectionId,
  sectionNumbers,
}: {
  sectionId: string | null
  sectionNumbers: Map<string, string>
}) {
  const { t } = useTranslation()
  const others = useOthers()
  const update = useUpdateMyPresence()
  useEffect(() => {
    update({ activeCellId: sectionId, selectionAt: Date.now() })
  }, [sectionId, update])
  if (others.length === 0) return null
  return (
    <span className="inline-flex" aria-live="polite">
      <AvatarStack
        people={others.map((o) => {
          const where = o.presence.activeCellId ? sectionNumbers.get(o.presence.activeCellId) : null
          return {
            id: o.connectionId,
            name: o.info.name,
            label: where ? t('reports.builder.presenceIn', { name: o.info.name, section: where }) : o.info.name,
          }
        })}
        max={4}
        moreLabel={(n) => t('reports.builder.presenceMore', { count: n })}
      />
    </span>
  )
}
