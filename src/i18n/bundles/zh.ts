// The Simplified Chinese dictionary as one lazily loaded chunk (see src/i18n/index.ts).
import base from '../zh.json'
import { mergeAreas } from './merge'

const areas = import.meta.glob<{ default: Record<string, unknown> }>('../locales/zh/*.json', { eager: true })

export default mergeAreas(base, areas)
