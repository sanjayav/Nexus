import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, ShieldCheck } from 'lucide-react'
import { BrandLockup, Button, NexusWordmark, Tabs, ThemeToggle } from '../../ui'
import LanguageSwitch from '../../components/LanguageSwitch'
import { useAuth } from '../../lib/session'
import { consoleKeys, useUpgradeRequests } from './queries'
import ProvisionSheet from './components/ProvisionSheet'
import TenantSheet from './components/TenantSheet'
import TenantsView from './views/TenantsView'
import RequestsView from './views/RequestsView'
import AuditView from './views/AuditView'

type View = 'tenants' | 'requests' | 'audit'

/**
 * /console — the platform console (Nexus staff). A separate surface from the
 * tenant app, on the same canvas-and-panel frame: tenants (plan, trial,
 * region, setup, health), requests for the full platform (contact, convert,
 * extend, decline), and the operations audit. Plan tiers are shown here only:
 * this is the one operator surface. Operators never see tenant ESG data.
 */
export default function PlatformConsole() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  const qc = useQueryClient()
  const [view, setView] = useState<View>('tenants')
  const [provisionOpen, setProvisionOpen] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const requests = useUpgradeRequests()
  const openRequests = (requests.data ?? []).filter((r) => r.status === 'open' || r.status === 'contacted').length

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-app)] px-2 pb-2 sm:px-3 sm:pb-3">
      <header className="flex h-[52px] items-center gap-3 px-2 sm:px-3">
        <NexusWordmark size="sm" />
        <span className="hidden rounded-[var(--radius-sm)] border border-[var(--border-default)] px-1.5 py-0.5 text-caption font-medium text-[var(--text-secondary)] sm:inline">
          {t('console.title')}
        </span>
        <span className="flex-1" />
        <span className="hidden items-center gap-1.5 text-caption text-[var(--text-secondary)] md:inline-flex">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          {t('console.staff', { name: user?.name ?? '' })}
        </span>
        <LanguageSwitch size="sm" />
        <ThemeToggle />
        <Button variant="ghost" size="sm" onClick={logout} icon={<LogOut className="h-4 w-4" aria-hidden />}>
          {t('console.signOut')}
        </Button>
      </header>

      <div className="min-h-[calc(100dvh-52px-12px)] rounded-[var(--radius-xl)] bg-[var(--bg-panel)] shadow-[var(--shadow-panel)]">
        <nav className="border-b border-[var(--border-subtle)] px-4 sm:px-6 lg:px-10" aria-label={t('console.title')}>
          <Tabs
            variant="underline"
            aria-label={t('console.title')}
            activeTab={view}
            onChange={(id) => setView(id as View)}
            tabs={[
              { id: 'tenants', label: t('console.nav.tenants') },
              { id: 'requests', label: t('console.nav.requests'), count: openRequests || undefined },
              { id: 'audit', label: t('console.nav.audit') },
            ]}
          />
        </nav>
        <main
          className="mx-auto max-w-[1440px] px-4 pb-10 pt-6 sm:px-6 lg:px-10 lg:pt-8"
          data-testid={`console-${view}`}
        >
          {view === 'tenants' && (
            <TenantsView
              openRequests={openRequests}
              onOpen={setOpenId}
              onProvision={() => setProvisionOpen(true)}
              onShowRequests={() => setView('requests')}
            />
          )}
          {view === 'requests' && <RequestsView />}
          {view === 'audit' && <AuditView />}
        </main>
        <footer className="border-t border-[var(--border-subtle)] px-4 py-5 sm:px-6 lg:px-10">
          <BrandLockup variant="partners" stacked={false} />
        </footer>
      </div>

      <ProvisionSheet
        open={provisionOpen}
        onClose={() => setProvisionOpen(false)}
        onCreated={() => void qc.invalidateQueries({ queryKey: consoleKeys.all })}
      />
      <TenantSheet tenantId={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}
