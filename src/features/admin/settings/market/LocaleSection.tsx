import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { useFmt } from '../../../../lib/fmt'
import { FieldSelect, SettingRow, SettingsCard } from '../../../../components/settings/primitives'
import { CURRENCIES, daysIn, TIMEZONES, VENUES, type DraftSectionProps } from './draft'

interface Props extends DraftSectionProps {
  fyInvalid: boolean
  /** Replace both year-end fields at once (keeps the day valid for the month). */
  setYearEnd: (month: string, day: string) => void
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Time zone, reporting currency, year end and listing venues. */
export function LocaleSection({ draft, set, disabled, uid, fyInvalid, setYearEnd }: Props) {
  const { t } = useTranslation()
  const f = useFmt()

  // Defaults the server applies when a field is left empty (server/tenancy/orgSettings.ts → effectiveSettings).
  const defaultTz = draft.market === 'cn' ? 'Asia/Shanghai' : 'UTC'
  const defaultCcy = draft.market === 'cn' ? 'CNY' : null

  const currencyName = (code: string) => {
    try {
      return new Intl.DisplayNames([f.localeFor()], { type: 'currency' }).of(code) ?? code
    } catch {
      return code
    }
  }
  const monthName = (m: number) =>
    new Intl.DateTimeFormat(f.localeFor(), { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2023, m - 1, 1)),
    )

  const tzOptions = draft.timezone && !TIMEZONES.includes(draft.timezone) ? [draft.timezone, ...TIMEZONES] : TIMEZONES
  const ccyOptions =
    draft.currency && !CURRENCIES.includes(draft.currency) ? [draft.currency, ...CURRENCIES] : CURRENCIES

  const onMonth = (month: string) => {
    if (!month) {
      setYearEnd('', '')
      return
    }
    const max = daysIn(month)
    setYearEnd(month, draft.fy_day && Number(draft.fy_day) <= max ? draft.fy_day : pad(max))
  }

  return (
    <SettingsCard>
      <SettingRow
        label={t('market.fields.timezone.label')}
        hint={t('market.fields.timezone.hint')}
        htmlFor={`${uid}-tz`}
        control={
          <FieldSelect
            id={`${uid}-tz`}
            value={draft.timezone}
            disabled={disabled}
            onChange={(v) => set('timezone', v)}
            className="sm:w-60"
            options={[
              { value: '', label: t('market.fields.default', { value: defaultTz }) },
              ...tzOptions.map((z) => ({ value: z, label: z.replace(/_/g, ' ') })),
            ]}
          />
        }
      />
      <SettingRow
        label={t('market.fields.currency.label')}
        hint={t('market.fields.currency.hint')}
        htmlFor={`${uid}-ccy`}
        control={
          <FieldSelect
            id={`${uid}-ccy`}
            value={draft.currency}
            disabled={disabled}
            onChange={(v) => set('currency', v)}
            className="sm:w-60"
            options={[
              {
                value: '',
                label: defaultCcy
                  ? t('market.fields.default', { value: defaultCcy })
                  : t('market.fields.currency.unset'),
              },
              ...ccyOptions.map((c) => ({ value: c, label: `${c} · ${currencyName(c)}` })),
            ]}
          />
        }
      />
      <SettingRow
        label={t('market.fields.fiscalYearEnd.label')}
        hint={t('market.fields.fiscalYearEnd.hint')}
        control={
          <div className="flex gap-2">
            <FieldSelect
              aria-label={t('market.fields.fiscalYearEnd.month')}
              value={draft.fy_month}
              disabled={disabled}
              invalid={fyInvalid && !draft.fy_month}
              onChange={onMonth}
              className="w-48"
              options={[
                { value: '', label: t('market.fields.default', { value: `${monthName(12)} 31` }) },
                ...Array.from({ length: 12 }, (_, i) => ({ value: pad(i + 1), label: monthName(i + 1) })),
              ]}
            />
            <FieldSelect
              aria-label={t('market.fields.fiscalYearEnd.day')}
              value={draft.fy_day}
              disabled={disabled || !draft.fy_month}
              onChange={(v) => set('fy_day', v)}
              className="w-20"
              options={[
                { value: '', label: '—' },
                ...Array.from({ length: daysIn(draft.fy_month) }, (_, i) => ({
                  value: pad(i + 1),
                  label: String(i + 1),
                })),
              ]}
            />
          </div>
        }
      />
      <SettingRow
        label={t('market.fields.venues.label')}
        hint={t('market.fields.venues.hint')}
        stack
        control={
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('market.fields.venues.label')}>
            {VENUES.map((v) => {
              const on = draft.listing_venues.includes(v)
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() =>
                    set(
                      'listing_venues',
                      on ? draft.listing_venues.filter((x) => x !== v) : [...draft.listing_venues, v],
                    )
                  }
                  className={`chip h-8 px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] disabled:cursor-not-allowed disabled:opacity-60 ${on ? 'chip-active' : ''}`}
                >
                  {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {t(`market.fields.venues.options.${v}`)}
                </button>
              )
            })}
          </div>
        }
      />
    </SettingsCard>
  )
}
