import { useTranslation } from 'react-i18next'
import { scoreTone } from './model'

/** Plain-language band for a 0–100 score: strong, improving or needs work. */
export default function useScoreLabel() {
  const { t } = useTranslation()
  return (score: number) => {
    const tone = scoreTone(score)
    return t(`analytics.dqi.ring.${tone === 'success' ? 'strong' : tone === 'warning' ? 'improving' : 'needsWork'}`)
  }
}
