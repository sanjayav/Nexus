import { useTranslation } from 'react-i18next'
import { MessageSquare, Phone, Users } from 'lucide-react'
import { StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { UpgradeRequestDto } from '../api'

/** The organisation's open request: who sent it, when, and where it stands. */
export default function OpenRequest({ request, justSent = false }: { request: UpgradeRequestDto; justSent?: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const contacted = request.status === 'contacted'
  return (
    <div
      className="surface-paper rounded-[var(--radius-xl)] p-5"
      data-testid="open-request"
      data-status={request.status}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="type-h3 text-[var(--text-primary)]">
            {justSent ? t('subscription.request.sentTitle') : t('subscription.request.openTitle')}
          </p>
          <p className="mt-1 text-small text-[var(--text-secondary)]">
            {request.requestedBy
              ? t('subscription.request.sentBy', { name: request.requestedBy.name, date: f.date(request.createdAt) })
              : t('subscription.request.sentOn', { date: f.date(request.createdAt) })}
          </p>
        </div>
        <StatusPill tone={contacted ? 'info' : 'brand'} dot size="sm">
          {t(`subscription.request.status.${contacted ? 'contacted' : 'open'}`)}
        </StatusPill>
      </div>
      <p className="mt-3 max-w-[65ch] text-small text-[var(--text-secondary)]">
        {contacted ? t('subscription.request.contactedBody') : t('subscription.request.openBody')}
      </p>
      {(request.seats != null || request.contactPhone || request.message) && (
        <dl className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-4 text-small sm:grid-cols-2">
          {request.seats != null && (
            <div className="flex items-start gap-2">
              <Users className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <div>
                <dt className="text-caption text-[var(--text-tertiary)]">{t('subscription.form.seats')}</dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{f.number(request.seats)}</dd>
              </div>
            </div>
          )}
          {request.contactPhone && (
            <div className="flex items-start gap-2">
              <Phone className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <div>
                <dt className="text-caption text-[var(--text-tertiary)]">{t('subscription.form.phone')}</dt>
                <dd className="tabular-nums text-[var(--text-primary)]">{request.contactPhone}</dd>
              </div>
            </div>
          )}
          {request.message && (
            <div className="flex items-start gap-2 sm:col-span-2">
              <MessageSquare className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <div className="min-w-0">
                <dt className="text-caption text-[var(--text-tertiary)]">{t('subscription.form.message')}</dt>
                <dd className="whitespace-pre-line break-words text-[var(--text-primary)]">{request.message}</dd>
              </div>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}
