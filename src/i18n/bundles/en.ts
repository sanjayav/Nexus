// The English dictionary as one lazily loaded chunk (see src/i18n/index.ts).
import base from '../en.json'
import { mergeAreas } from './merge'

const areas = import.meta.glob<{ default: Record<string, unknown> }>('../locales/en/*.json', { eager: true })

export default mergeAreas(base, areas)
