import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LogOut, Plus, Search, ShieldCheck } from 'lucide-react'
import { Button, StateBoundary, StatusPill, SkeletonTable } from '../../ui'
import NexusBrand from '../../ui/NexusBrand'
import LanguageSwitch from '../auth/components/LanguageSwitch'
import { useAuth } from '../auth/AuthContext'
import { platform, type OperatorAuditRow, type TenantSummary } from '../../lib/api'
import { useFmt } from '../../lib/fmt'
import { inputClass } from '../../ui/tableMotion'
import ProvisionSheet from './components/ProvisionSheet'
import TenantSheet from './components/TenantSheet'
import { regionLabel } from './labels'

/**
 * /console — the platform console (Nexus staff). A separate surface from the
 * tenant app: tenants with plan, region, setup progress and health; provision
 * a tenant; open a tenant for invitations, support access and suspension;
 * the operations audit. Operators never see tenant ESG data here.
 */
type Tab = 'all' | 'setup' | 'attention' | 'suspended'

export default function PlatformConsole() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { user, logout } = useAuth()
  const [view, setView] = useState<'tenants' | 'audit'>('tenants')
  const [tenants, setTenants] = useState<TenantSummary[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [provisionOpen, setProvisionOpen] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [audit, setAudit] = useState<OperatorAuditRow[] | null>(null)
  const [auditError, setAuditError] = useState<unknown>(null)
  const zh = !!i18n.language?.startsWith('zh')

  const load = useCallback(async () => {
    setError(null)
    try { setTenants(await platform.tenants()) } catch (e) { setError(e) }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (view !== 'audit') return
    setAuditError(null)
    platform.audit().then(setAudit).catch(setAuditError)
  }, [view])

  const counts = useMemo(() => {
    const list = tenants ?? []
    return {
      all: list.length,
      setup: list.filter(x => x.status === 'active' && !x.setup?.kickedOff).length,
      attention: list.filter(x => (x.health ?? []).some(h => h !== 'suspended')).length,
      suspended: list.filter(x => x.status === 'suspended').length,
    }
  }, [tenants])
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (tenants ?? []).filter(x => {
      if (tab === 'setup' && !(x.status === 'active' && !x.setup?.kickedOff)) return false
      if (tab === 'attention' && !(x.health ?? []).some(h => h !== 'suspended')) return false
      if (tab === 'suspended' && x.status !== 'suspended') return false
      if (!needle) return true
      return [x.name, x.nameZh, x.legalName, x.legalNameZh, x.uscc, x.id, x.slug].some(v => v?.toLowerCase().includes(needle))
    })
  }, [tenants, tab, q])

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-secondary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]">
        <div className="mx-auto flex max-w-[1240px] items-center gap-3 px-4 py-3 sm:px-6">
          <NexusBrand size="sm" showAttribution={false} variant="light" />
          <span className="hidden text-small font-semibold text-[var(--text-primary)] sm:inline">{t('console.title')}</span>
          <span className="flex-1" />
          <span className="hidden items-center gap-1.5 text-caption text-[var(--text-secondary)] md:inline-flex"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />{t('console.staff', { name: user?.name ?? '' })}</span>
          <LanguageSwitch size="sm" />
          <Button variant="ghost" size="sm" onClick={logout} icon={<LogOut className="h-4 w-4" aria-hidden />}>{t('console.signOut')}</Button>
        </div>
        <nav aria-label={t('console.title')} className="mx-auto flex max-w-[1240px] gap-1 px-4 sm:px-6">
          {(['tenants', 'audit'] as const).map(v => (
            <button key={v} type="button" onClick={() => setView(v)} aria-current={view === v ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-small font-medium ${view === v ? 'border-[var(--color-brand)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
              {t(`console.nav.${v}`)}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        {view === 'tenants' ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="type-h1 text-[var(--text-primary)]">{t('console.tenants.title')}</h1>
                <p className="mt-1 text-small text-[var(--text-secondary)]">{t('console.tenants.intro')}</p>
              </div>
              <Button onClick={() => setProvisionOpen(true)} icon={<Plus className="h-4 w-4" aria-hidden />} data-testid="console-new-tenant">{t('console.tenants.new')}</Button>
            </div>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div role="tablist" aria-label={t('console.tenants.filter')} className="flex gap-1 overflow-x-auto">
                {(['all', 'setup', 'attention', 'suspended'] as const).map(k => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`whitespace-nowrap rounded-full px-3 py-1.5 text-small ${tab === k ? 'bg-[var(--bg-inverse)] text-[var(--text-inverse)]' : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]'}`}>
                    {t(`console.tenants.tabs.${k}`)} <span className="tabular-nums opacity-70">{counts[k]}</span>
                  </button>
                ))}
              </div>
              <label className="relative sm:ml-auto sm:w-[320px]">
                <span className="sr-only">{t('console.tenants.search')}</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
                <input type="search" className={`${inputClass} pl-9`} placeholder={t('console.tenants.search')} value={q} onChange={e => setQ(e.target.value)} />
              </label>
            </div>
            <div className="mt-4">
              <StateBoundary
                loading={!tenants && !error}
                error={error}
                onRetry={() => void load()}
                empty={!!tenants && shown.length === 0}
                skeleton={<SkeletonTable rows={8} cols={6} framed />}
                errorState={{ title: t('console.tenants.errorTitle') }}
                emptyState={tenants && tenants.length === 0
                  ? { art: 'setup', title: t('console.tenants.emptyTitle'), body: t('console.tenants.emptyBody'), cta: { label: t('console.tenants.new'), onClick: () => setProvisionOpen(true) }, framed: true }
                  : { variant: 'filtered', title: t('console.tenants.noMatch'), onClearFilters: () => { setQ(''); setTab('all') }, framed: true }}
              >
                <ul className="surface-paper divide-y divide-[var(--border-subtle)]" aria-label={t('console.tenants.title')}>
                  {shown.map(x => {
                    const display = zh && x.nameZh ? x.nameZh : x.name
                    const flags = (x.health ?? []).filter(h => h !== 'suspended')
                    return (
                      <li key={x.id}>
                        <button type="button" onClick={() => setOpenId(x.id)} className="grid w-full grid-cols-1 gap-2 px-4 py-3 text-left hover:bg-[var(--bg-hover)] md:grid-cols-[minmax(0,2fr)_1fr_1fr_1.2fr_0.8fr_1fr] md:items-center" data-tenant={x.name}>
                          <span className="min-w-0">
                            <span className="block truncate text-small font-semibold text-[var(--text-primary)]">{display}</span>
                            <span className="block truncate font-mono text-caption text-[var(--text-tertiary)]">{x.uscc ?? x.slug}</span>
                          </span>
                          <span className="text-small text-[var(--text-secondary)]">
                            {regionLabel(x.region, i18n.language)} · {t(`console.market.${x.market}`)}
                          </span>
                          <span className="text-small text-[var(--text-secondary)]">{t(`console.plans.${x.plan}`)}</span>
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" aria-hidden>
                              <span className="block h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${((x.setup?.completed ?? 0) / (x.setup?.total || 7)) * 100}%` }} />
                            </span>
                            <span className="text-caption tabular-nums text-[var(--text-secondary)]">{t('console.tenants.setupValue', { done: x.setup?.completed ?? 0, total: x.setup?.total ?? 7 })}</span>
                          </span>
                          <span className="text-caption tabular-nums text-[var(--text-secondary)]">{t('console.tenants.membersValue', { count: x.members, pending: x.pendingInvites })}</span>
                          <span className="flex flex-wrap items-center gap-1.5">
                            {x.status === 'suspended'
                              ? <StatusPill tone="neutral" size="sm">{t('console.status.suspended')}</StatusPill>
                              : flags.length
                                ? flags.map(h => <StatusPill key={h} tone="warning" size="sm" title={t(`console.health.${h}`)}>{t(`console.health.${h}`)}</StatusPill>)
                                : <StatusPill tone="success" size="sm">{t('console.health.ok')}</StatusPill>}
                            {x.lastActivity && <span className="hidden text-caption text-[var(--text-tertiary)] xl:inline">{f.relative(x.lastActivity)}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </StateBoundary>
            </div>
          </>
        ) : (
          <>
            <h1 className="type-h1 text-[var(--text-primary)]">{t('console.audit.title')}</h1>
            <p className="mt-1 text-small text-[var(--text-secondary)]">{t('console.audit.intro')}</p>
            <div className="mt-4">
              <StateBoundary loading={!audit && !auditError} error={auditError} empty={!!audit && audit.length === 0}
                emptyState={{ title: t('console.audit.empty'), framed: true }} skeleton={<SkeletonTable rows={8} cols={4} framed />}>
                <ul className="surface-paper divide-y divide-[var(--border-subtle)]">
                  {(audit ?? []).map(a => (
                    <li key={a.id} className="grid grid-cols-1 gap-1 px-4 py-2.5 text-small md:grid-cols-[180px_1fr_1.2fr_1.5fr]">
                      <span className="tabular-nums text-[var(--text-tertiary)]">{f.dateTime(a.created_at)}</span>
                      <span className="text-[var(--text-secondary)]">{a.operator_email}</span>
                      <span className="font-medium text-[var(--text-primary)]">{t(`console.actions.${a.action.replace(/\./g, '_')}`, { defaultValue: a.action })}</span>
                      <span className="truncate text-[var(--text-secondary)]">{a.target_name ?? '—'}</span>
                    </li>
                  ))}
                </ul>
              </StateBoundary>
            </div>
          </>
        )}
      </main>

      <ProvisionSheet open={provisionOpen} onClose={() => setProvisionOpen(false)} onCreated={() => void load()} />
      <TenantSheet tenantId={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />
    </div>
  )
}
