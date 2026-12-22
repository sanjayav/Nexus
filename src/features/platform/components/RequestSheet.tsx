import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Mail, Phone, PhoneCall, XCircle } from 'lucide-react'
import { Button, SideSheet, StatusPill, Textarea, notify, useConfirm } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import { useFmt } from '../../../lib/fmt'
import type { UpgradeRequestRow } from '../api'
import { useExtendTrial, useUpdateUpgradeRequest } from '../queries'
import TrialBadge from './TrialBadge'
import ConvertForm from './ConvertForm'
import ExtendTrialForm from './ExtendTrialForm'
import { requestTone } from './requestTone'

/**
 * One request for the full platform: who asked and what they said, the
 * organisation's trial, operator notes, and the actions — mark contacted,
 * convert (internal tier + seats), extend the trial, decline. Closed
 * requests are read-only with who handled them and when.
 */
export default function RequestSheet({ request, onClose }: { request: UpgradeRequestRow | null; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const update = useUpdateUpgradeRequest()
  const extend = useExtendTrial()
  const [notes, setNotes] = useState('')
  useEffect(() => {
    setNotes(request?.notes ?? '')
  }, [request?.id, request?.notes])

  // Keep the last request on screen while the sheet animates out.
  const [shown, setShown] = useState(request)
  useEffect(() => {
    if (request) setShown(request)
  }, [request])
  const r = request ?? shown
  if (!r) return null
  const open = r.status === 'open' || r.status === 'contacted'
  const org = i18n.language.startsWith('zh') && r.orgNameZh ? r.orgNameZh : r.orgName
  const notesValue = notes.trim() || null

  const patch = (
    status: UpgradeRequestRow['status'],
    extra: { convertTo?: 'standard' | 'enterprise'; seats?: number | null } = {},
    ok?: string,
  ) =>
    update.mutate(
      { id: r.id, status, notes: notesValue, ...extra },
      {
        onSuccess: (res) =>
          notify.success(
            ok ?? t('console.requests.saved'),
            res.clientEmailed === false ? { description: t('console.requests.notEmailed') } : undefined,
          ),
        onError: (e) => notify.error(t('console.detail.failed'), { description: errorMessage(e) }),
      },
    )

  async function decline() {
    const ok = await confirm({
      title: t('console.requests.declineConfirm', { org }),
      description: t('console.requests.declineBody'),
      confirmLabel: t('console.requests.decline'),
      tone: 'destructive',
    })
    if (ok) patch('declined', {}, t('console.requests.declined'))
  }

  return (
    <SideSheet
      open={Boolean(request)}
      onClose={onClose}
      width={600}
      busy={update.isPending}
      title={org}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {t('console.requests.receivedOn', { date: f.dateTime(r.createdAt) })}
          <StatusPill tone={requestTone(r.status)} size="sm">
            {t(`console.requests.status.${r.status}`)}
          </StatusPill>
        </span>
      }
    >
      <div className="space-y-7" data-testid="request-sheet">
        <SheetSection title={t('console.requests.requester')}>
          {r.requestedBy ? (
            <div className="space-y-1.5 text-small">
              <p className="font-medium text-[var(--text-primary)]">{r.requestedBy.name}</p>
              <a
                href={`mailto:${r.requestedBy.email}`}
                className="inline-flex items-center gap-1.5 text-[var(--text-link)] hover:underline"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden />
                {r.requestedBy.email}
              </a>
              {r.contactPhone && (
                <a
                  href={`tel:${r.contactPhone.replace(/\s/g, '')}`}
                  className="flex items-center gap-1.5 tabular-nums text-[var(--text-link)] hover:underline"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden />
                  {r.contactPhone}
                </a>
              )}
            </div>
          ) : (
            <p className="text-small text-[var(--text-tertiary)]">{t('console.requests.requesterGone')}</p>
          )}
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-small">
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.seatsEstimate')}</dt>
            <dd className="tabular-nums">{r.seats ?? '—'}</dd>
          </dl>
          {r.message && (
            <blockquote className="mt-3 whitespace-pre-line break-words border-l-2 border-[var(--border-strong)] pl-3 text-small text-[var(--text-secondary)]">
              {r.message}
            </blockquote>
          )}
        </SheetSection>

        <SheetSection title={t('console.requests.organisation')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-small">
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.trial')}</dt>
            <dd>
              {r.plan === 'trial' ? (
                <TrialBadge facts={r} plan={r.plan} />
              ) : (
                <span className="text-[var(--text-primary)]">
                  {t(`console.plans.${r.plan}`, { defaultValue: r.plan })}
                </span>
              )}
            </dd>
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.trialDates')}</dt>
            <dd className="text-[var(--text-primary)]">
              {r.trialStartedAt || r.trialEndsAt
                ? t('console.requests.trialRange', { start: f.date(r.trialStartedAt), end: f.date(r.trialEndsAt) })
                : '—'}
            </dd>
            <dt className="text-[var(--text-tertiary)]">{t('console.detail.market')}</dt>
            <dd>{t(`console.market.${r.market}`)}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.seatLimit')}</dt>
            <dd className="tabular-nums">{r.seatLimit ?? t('console.convert.unlimited')}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.source')}</dt>
            <dd>{t(`console.trial.source.${r.signupSource}`)}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('console.requests.slug')}</dt>
            <dd className="font-mono text-caption text-[var(--text-secondary)]">{r.orgSlug}</dd>
          </dl>
        </SheetSection>

        <SheetSection title={t('console.requests.notes')}>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={4000}
            disabled={!open}
            aria-label={t('console.requests.notes')}
            placeholder={t('console.requests.notesPlaceholder')}
          />
          {open && notesValue !== (r.notes ?? null) && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              loading={update.isPending}
              onClick={() => patch(r.status, {}, t('console.requests.notesSaved'))}
            >
              {t('console.requests.saveNotes')}
            </Button>
          )}
        </SheetSection>

        {open ? (
          <>
            <SheetSection title={t('console.requests.convertTitle')} description={t('console.requests.convertBody')}>
              <ConvertForm
                initialSeats={r.seats}
                busy={update.isPending}
                submitLabel={t('console.requests.convert')}
                onConvert={(v) =>
                  patch('converted', { convertTo: v.plan, seats: v.seats }, t('console.requests.converted', { org }))
                }
              />
            </SheetSection>
            {r.plan === 'trial' && r.trialEndsAt && (
              <SheetSection title={t('console.extend.title')} description={t('console.extend.body')}>
                <ExtendTrialForm
                  busy={extend.isPending}
                  onExtend={(v) =>
                    extend.mutate(
                      { id: r.orgId, ...v },
                      {
                        onSuccess: () => notify.success(t('console.extend.done', { count: v.days })),
                        onError: (e) => notify.error(t('console.detail.failed'), { description: errorMessage(e) }),
                      },
                    )
                  }
                />
              </SheetSection>
            )}
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-5">
              {r.status === 'open' && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<PhoneCall className="h-3.5 w-3.5" aria-hidden />}
                  loading={update.isPending}
                  onClick={() => patch('contacted', {}, t('console.requests.markedContacted'))}
                  data-testid="request-contacted"
                >
                  {t('console.requests.markContacted')}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                icon={<XCircle className="h-3.5 w-3.5" aria-hidden />}
                onClick={() => void decline()}
                data-testid="request-decline"
              >
                {t('console.requests.decline')}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-small text-[var(--text-secondary)]">
            {t('console.requests.closedBy', {
              status: t(`console.requests.status.${r.status}`),
              who: r.handledBy?.email ?? '—',
              date: f.dateTime(r.handledAt),
            })}
          </p>
        )}
      </div>
    </SideSheet>
  )
}

function SheetSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
      {description && <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}
