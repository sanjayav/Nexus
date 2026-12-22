import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import { measureCode } from '../components/ixbrlFacts'

/**
 * Unit display. Codes with a localised name (CNY → 元, tce → 吨标准煤) come
 * from ixbrl.units.*; ratios split on `_per_`; chemistry is subscripted.
 */
export function useUnitLabel() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const one = (code: string) => {
    const key = `ixbrl.units.${code}`
    return i18n.exists(key) ? t(key) : f.unit(code)
  }
  return (measure: string | null): string => {
    const code = measureCode(measure)
    if (!code) return ''
    if (code.includes('_per_')) {
      const [num, den] = code.split('_per_')
      return `${one(num)}/${one(den)}`
    }
    return one(code)
  }
}
