import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Circle } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import { Progress } from '../../../ui'
import type { HomeAccess, HomeSetup } from '../../../../shared/home'
import HomeCard from './HomeCard'
import { firstOpen } from '../../../lib/routeAccess'

/** Tenant admin: the setup checklist (E1's /api/setup-checklist state), until kickoff. */
export function SetupBlock({ setup, can }: { setup: HomeSetup; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const to = firstOpen(can, '/setup')
  const complete = !!setup.kickoffAt
  // The cycle can start before every step is ticked (e.g. invitations still open): never call that "complete".
  const finished = complete && setup.completed >= setup.total
  const subtitle = !complete
    ? t('home.setup.progress', { done: setup.completed, total: setup.total })
    : finished
      ? t('home.setup.done', { date: f.date(setup.kickoffAt) })
      : t('home.setup.startedOpen', { date: f.date(setup.kickoffAt), done: setup.completed, total: setup.total })
  return (
    <HomeCard
      id="home-setup"
      tone={complete ? undefined : 'brand'}
      title={t('home.setup.title')}
      subtitle={subtitle}
      link={
        to && !finished
          ? { to, label: !complete && setup.readyForKickoff ? t('home.setup.kickoff') : t('home.setup.continue') }
          : null
      }
    >
      <Progress
        className="mb-4"
        size="md"
        value={setup.total ? (setup.completed / setup.total) * 100 : 0}
        tone={complete ? 'success' : 'brand'}
        label={t('home.setup.title')}
      />
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
        {setup.steps.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-small" data-step={s.key} data-done={s.done}>
            {s.done ? (
              <Check className="w-4 h-4 text-[var(--status-success)] flex-shrink-0" aria-hidden />
            ) : (
              <Circle className="w-4 h-4 text-[var(--text-tertiary)] flex-shrink-0" aria-hidden />
            )}
            <span className={s.done ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)] font-medium'}>
              {t(`home.setup.steps.${s.key}`, { defaultValue: s.key })}
            </span>
            <span className="sr-only">{s.done ? t('home.setup.stepDone') : t('home.setup.stepOpen')}</span>
          </li>
        ))}
      </ol>
    </HomeCard>
  )
}

/** Tenant admin: access health tiles, each linking to its fix when the admin can open it. */
export function AccessBlock({ access, can }: { access: HomeAccess; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const people = can('/admin/users') ? '/admin/users' : null
  const assign = can('/admin/assignments') ? '/admin/assignments' : null
  const tiles: Array<{
    id: string
    label: string
    value: number | null
    hint?: string
    to: string | null
    warn?: boolean
  }> = [
    {
      id: 'members',
      label: t('home.access.members'),
      value: access.users.active,
      hint: access.users.inactive > 0 ? t('home.access.inactive', { count: access.users.inactive }) : undefined,
      to: people,
    },
    {
      id: 'invites',
      label: t('home.access.pendingInvites'),
      value: access.invites.pending,
      hint: access.invites.expired > 0 ? t('home.access.expiredInvites', { count: access.invites.expired }) : undefined,
      to: people,
      warn: access.invites.expired > 0,
    },
    {
      id: 'noRole',
      label: t('home.access.withoutRole'),
      value: access.users.withoutRole,
      to: people,
      warn: access.users.withoutRole > 0,
    },
    { id: 'admins', label: t('home.access.admins'), value: access.admins, to: people, warn: access.admins <= 1 },
    {
      id: 'unassigned',
      label: t('home.access.unassigned'),
      value: access.unassignedItems,
      hint: t('home.access.frameworks', { count: access.enabledFrameworks }),
      to: assign,
      warn: (access.unassignedItems ?? 0) > 0,
    },
    {
      id: 'entities',
      label: t('home.access.entities'),
      value: access.entities,
      to: can('/setup') ? '/setup?step=entities' : null,
    },
  ]
  return (
    <HomeCard
      id="home-access"
      title={t('home.access.title')}
      link={people ? { to: people, label: t('home.access.manage') } : null}
    >
      {access.admins <= 1 && (
        <p
          className="mb-4 flex items-start gap-2 rounded-[var(--radius-lg)] bg-[var(--status-warning-soft)] px-3.5 py-2.5 text-small text-[var(--text-primary)]"
          role="note"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
          {t('home.access.singleAdmin')}
        </p>
      )}
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {tiles.map((x) => {
          const body = (
            <>
              <span className="block type-caption text-[var(--text-tertiary)]">{x.label}</span>
              <span
                className={`block type-h1 type-figure ${x.warn && (x.value ?? 0) > 0 && x.id !== 'admins' ? 'text-[var(--status-warning)]' : 'text-[var(--text-primary)]'}`}
              >
                {x.value ?? '—'}
              </span>
              {x.hint && <span className="block type-caption text-[var(--text-tertiary)]">{x.hint}</span>}
            </>
          )
          return (
            <li key={x.id} data-tile={x.id}>
              {x.to ? (
                <Link
                  to={x.to}
                  className="block h-full rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] px-3.5 py-3 hover:bg-[var(--bg-hover)] transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  {body}
                </Link>
              ) : (
                <div className="h-full rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] px-3.5 py-3">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </HomeCard>
  )
}
