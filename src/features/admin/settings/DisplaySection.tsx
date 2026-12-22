import { useTranslation } from 'react-i18next'
import { SegmentedControl } from '../../../ui'
import ThemeToggle from '../../../ui/ThemeToggle'
import { useDensity } from '../../../lib/density'
import { SettingRow, SettingsCard, SettingsSection } from '../../../components/settings/primitives'

/** Appearance and density: stored in this browser only. */
export default function DisplaySection() {
  const { t } = useTranslation()
  const { density, setDensity } = useDensity()
  return (
    <SettingsSection title={t('settings.display.heading')} description={t('settings.display.intro')}>
      <SettingsCard>
        <SettingRow
          label={t('settings.display.appearance')}
          hint={t('settings.display.appearanceHint')}
          control={<ThemeToggle />}
        />
        <SettingRow
          label={t('settings.display.density')}
          hint={t('settings.display.densityHint')}
          control={
            <SegmentedControl
              aria-label={t('settings.display.densityAria')}
              value={density}
              onChange={setDensity}
              options={[
                { value: 'comfortable', label: t('settings.display.comfortable') },
                { value: 'compact', label: t('settings.display.compact') },
              ]}
            />
          }
        />
      </SettingsCard>
    </SettingsSection>
  )
}
