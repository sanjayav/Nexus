import { useTranslation } from 'react-i18next'
import type { EventKind, RecordState } from '../model'

const humanise = (s: string) => {
  const words = s.replace(/[_.-]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Localised names for ledger events, record types and record states. */
export function useLedgerLabels() {
  const { t } = useTranslation()
  return {
    event: (k: EventKind) => t(`blockchain.eventType.${k}`),
    record: (type: string) => t(`blockchain.recordType.${type}`, { defaultValue: humanise(type) }),
    status: (s: RecordState) => t(`blockchain.status.${s}`),
  }
}
