import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'
import { Banner, Button, Input, Textarea } from '../../../ui'
import { errorCode, errorMessage } from '../../../lib/http/client'
import type { useRequestFullPlatform } from '../queries'
import { MESSAGE_MAX, validateRequest } from '../requestValidation'

/**
 * "Request full platform" — optional seat estimate, contact phone and a
 * message. The server saves the request, alerts the Aeiforo team and emails
 * the requester a confirmation. Conflicts (already open, already full) are
 * resolved by re-reading the view, which then shows the right state.
 */
export default function RequestForm({ mutation }: { mutation: ReturnType<typeof useRequestFullPlatform> }) {
  const { t } = useTranslation()
  const [seats, setSeats] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [touched, setTouched] = useState(false)
  const errors = validateRequest({ seats, phone, message })
  const show = (k: keyof typeof errors) => (touched && errors[k] ? t(`subscription.form.errors.${k}`) : undefined)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.keys(errors).length > 0 || mutation.isPending) return
    mutation.mutate({
      seats: seats.trim() ? Number(seats.trim()) : null,
      contactPhone: phone.trim() || null,
      message: message.trim() || null,
    })
  }

  const code = mutation.isError ? errorCode(mutation.error) : null
  const failure =
    mutation.isError && code !== 'request_open' && code !== 'already_full'
      ? code === 'session_required'
        ? t('subscription.form.errors.sessionRequired')
        : errorMessage(mutation.error)
      : null

  return (
    <form
      onSubmit={submit}
      noValidate
      className="max-w-[720px] space-y-5"
      aria-labelledby="request-title"
      data-testid="request-form"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          label={t('subscription.form.seats')}
          hint={t('subscription.form.seatsHint')}
          inputMode="numeric"
          value={seats}
          onChange={(e) => setSeats(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={() => setTouched(true)}
          error={show('seats')}
          data-testid="request-seats"
        />
        <Input
          label={t('subscription.form.phone')}
          hint={t('subscription.form.phoneHint')}
          type="tel"
          autoComplete="tel"
          value={phone}
          maxLength={40}
          onChange={(e) => setPhone(e.target.value)}
          onBlur={() => setTouched(true)}
          error={show('phone')}
        />
      </div>
      <Textarea
        label={t('subscription.form.message')}
        hint={t('subscription.form.messageHint', { count: MESSAGE_MAX - message.length })}
        value={message}
        maxLength={MESSAGE_MAX}
        rows={4}
        onChange={(e) => setMessage(e.target.value)}
        error={show('message')}
        data-testid="request-message"
      />
      {failure && <Banner tone="danger">{failure}</Banner>}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          loading={mutation.isPending}
          icon={<Send className="h-4 w-4" aria-hidden />}
          data-testid="request-submit"
        >
          {t('subscription.banner.request')}
        </Button>
        <p className="text-caption text-[var(--text-tertiary)]">{t('subscription.form.footnote')}</p>
      </div>
    </form>
  )
}
