import type { PillTone } from '../../../ui'
import type { UpgradeStatus } from '../api'

/** Pill tone per request status: open asks for action, contacted is in flight, converted is done. */
export function requestTone(status: UpgradeStatus): PillTone {
  switch (status) {
    case 'open':
      return 'warning'
    case 'contacted':
      return 'info'
    case 'converted':
      return 'success'
    case 'declined':
      return 'neutral'
  }
}
