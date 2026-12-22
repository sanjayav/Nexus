import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { Button, Field, controlClass, notify } from '../../../../ui'
import { errorMessage } from '../../../../lib/http/client'
import { FieldError } from '../../../../components/settings/primitives'
import type { ImChannelId, OrgWebhook, OrgWebhookInput } from '../../api'
import { useSaveOrgWebhook } from '../../queries'
import { groupsOf, HOSTS, hostOk, KIND_GROUPS, kindsOf, supportsSecret } from './model'

interface Props {
  channel: ImChannelId
  /** null when connecting the channel for the first time. */
  row: OrgWebhook | null
  onDone: () => void
}

/** Connect or edit one team-chat robot. The stored URL and secret are never sent back, so blank keeps them. */
export function ChannelEditor({ channel, row, onDone }: Props) {
  const { t } = useTranslation()
  const uid = useId()
  const save = useSaveOrgWebhook()
  const [url, setUrl] = useState('')
  const [secret, setSecret] = useState('')
  const [clearSecret, setClearSecret] = useState(false)
  const [label, setLabel] = useState(row?.label ?? '')
  const [allKinds, setAllKinds] = useState(!row?.kinds?.length)
  const [groups, setGroups] = useState<string[]>(() =>
    row?.kinds?.length ? groupsOf(row.kinds) : KIND_GROUPS.map((g) => g.id),
  )
  const [touched, setTouched] = useState(false)

  const name = t(`notifyChannels.channels.${channel}.name`)
  const signs = supportsSecret(channel)
  const urlRequired = !row
  const urlInvalid = (url.trim() !== '' || (urlRequired && touched)) && !hostOk(channel, url)
  const kindsInvalid = !allKinds && groups.length === 0

  const toggleGroup = (id: string) => {
    if (allKinds) {
      setAllKinds(false)
      setGroups([id])
      return
    }
    setGroups((gs) => (gs.includes(id) ? gs.filter((x) => x !== id) : [...gs, id]))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (urlInvalid || (urlRequired && !url.trim()) || kindsInvalid) return
    const kinds = kindsOf(allKinds, groups)
    const cleanSecret = signs && secret.trim() ? secret.trim() : null
    try {
      if (row) {
        const patch: Partial<Omit<OrgWebhookInput, 'channel'>> = { label: label.trim() || null, kinds }
        if (url.trim()) patch.webhook_url = url.trim()
        if (cleanSecret) patch.secret = cleanSecret
        else if (signs && clearSecret) patch.secret = null
        await save.mutateAsync({ id: row.id, patch })
      } else {
        await save.mutateAsync({
          input: {
            channel,
            webhook_url: url.trim(),
            secret: cleanSecret,
            label: label.trim() || null,
            enabled: true,
            kinds,
          },
        })
      }
      notify.success(t('notifyChannels.saved', { channel: name }), { description: t('notifyChannels.savedHint') })
      onDone()
    } catch {
      // The error renders inline below the form (save.error).
    }
  }

  const chip = (on: boolean) =>
    `chip h-9 px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] ${on ? 'chip-active' : ''}`

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-4 sm:px-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          className="sm:col-span-2"
          label={t('notifyChannels.form.url')}
          hint={
            row
              ? t('notifyChannels.form.urlKeep', { hint: row.webhook_hint ?? '' })
              : t(`notifyChannels.channels.${channel}.urlHint`)
          }
          error={urlInvalid ? t('notifyChannels.form.urlInvalid', { host: HOSTS[channel].join(' / ') }) : undefined}
          required={urlRequired}
        >
          <input
            id={`${uid}-url`}
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={`https://${HOSTS[channel][0]}/…`}
            className={`${controlClass({ invalid: urlInvalid })} font-mono`}
          />
        </Field>

        {signs ? (
          <div>
            <Field
              label={t(`notifyChannels.channels.${channel}.secretLabel`)}
              hint={row?.has_secret ? t('notifyChannels.form.secretKeep') : t('notifyChannels.form.secretHint')}
            >
              <input
                id={`${uid}-secret`}
                type="password"
                autoComplete="new-password"
                value={secret}
                onChange={(e) => {
                  setSecret(e.target.value)
                  if (e.target.value) setClearSecret(false)
                }}
                placeholder="SEC…"
                className={`${controlClass()} font-mono`}
              />
            </Field>
            {row?.has_secret && !secret && (
              <label className="mt-2 inline-flex items-center gap-2 text-caption text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={clearSecret}
                  onChange={(e) => setClearSecret(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-brand)]"
                />
                {t('notifyChannels.form.clearSecret')}
              </label>
            )}
          </div>
        ) : (
          <p className="text-caption text-[var(--text-tertiary)] sm:pt-7">{t('notifyChannels.signing.notSupported')}</p>
        )}

        <Field label={t('notifyChannels.form.label')} hint={t('notifyChannels.form.labelHint')}>
          <input
            id={`${uid}-label`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('notifyChannels.form.labelPlaceholder')}
            className={controlClass()}
          />
        </Field>

        <fieldset className="sm:col-span-2">
          <legend className="text-small font-medium text-[var(--text-primary)]">
            {t('notifyChannels.form.kinds')}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" aria-pressed={allKinds} onClick={() => setAllKinds(true)} className={chip(allKinds)}>
              {allKinds && <Check className="h-3.5 w-3.5" aria-hidden />}
              {t('notifyChannels.kinds.all')}
            </button>
            {KIND_GROUPS.map((g) => {
              const on = !allKinds && groups.includes(g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleGroup(g.id)}
                  className={chip(on)}
                >
                  {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {t(`notifyChannels.kinds.groups.${g.id}`)}
                </button>
              )
            })}
          </div>
          <FieldError>{kindsInvalid ? t('notifyChannels.form.kindsInvalid') : null}</FieldError>
        </fieldset>
      </div>

      {save.error && (
        <p role="alert" className="mt-3 break-words text-small text-[var(--status-danger)]">
          {errorMessage(save.error)}
        </p>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {row ? t('notifyChannels.form.update') : t('notifyChannels.form.save')}
        </Button>
      </div>
    </form>
  )
}
