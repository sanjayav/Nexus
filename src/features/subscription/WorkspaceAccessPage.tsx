import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { PageHeader, Section, SkeletonLines, StateBoundary } from '../../ui'
import { crossfadeVariants } from '../../ui/motion'
import { useBilling, useRequestFullPlatform } from './queries'
import TrialStatus from './components/TrialStatus'
import Capabilities from './components/Capabilities'
import RequestForm from './components/RequestForm'
import OpenRequest from './components/OpenRequest'
import NotAllowed from './components/NotAllowed'
import type { BillingViewDto } from './api'

type FullPlatformRequest = ReturnType<typeof useRequestFullPlatform>

/**
 * /settings/workspace-access — the organisation's free trial and the way to
 * the full platform. Any member sees the trial status; organisation
 * administrators can request the full platform (one open request at a time).
 * No prices, plan tiers or "upgrade" wording: clients see the days left and
 * one action.
 */
export default function WorkspaceAccessPage() {
  const { t } = useTranslation()
  const view = useBilling()
  // Owned here, not by the form: the form unmounts as soon as the request is
  // open, and the page still needs to know it was sent in this visit.
  const send = useRequestFullPlatform()

  return (
    <>
      <PageHeader title={t('subscription.page.title')} description={t('subscription.page.description')} />
      <StateBoundary
        loading={view.isPending}
        error={view.error}
        hasData={view.data !== undefined}
        onRetry={() => void view.refetch()}
        skeleton={<SkeletonLines lines={6} />}
        errorState={{ title: t('subscription.page.errorTitle') }}
      >
        {() => view.data && <Body data={view.data} send={send} />}
      </StateBoundary>
    </>
  )
}

function Body({ data, send }: { data: BillingViewDto; send: FullPlatformRequest }) {
  const { t } = useTranslation()
  const { subscription: sub, openRequest, canRequest } = data
  const full = sub.state === 'active'
  const mode = full ? 'full' : openRequest ? 'open' : canRequest ? 'form' : 'notAllowed'

  return (
    <div className="space-y-10">
      <TrialStatus sub={sub} />
      {!full && (
        <Section
          title={t('subscription.capabilities.title')}
          description={t('subscription.capabilities.description')}
          divided
        >
          <Capabilities />
        </Section>
      )}
      {!full && (
        <Section
          id="request"
          title={<span id="request-title">{t('subscription.request.title')}</span>}
          description={mode === 'form' ? t('subscription.request.description') : undefined}
          divided
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={mode} variants={crossfadeVariants} initial="initial" animate="enter" exit="exit">
              {mode === 'form' && <RequestForm mutation={send} />}
              {mode === 'open' && openRequest && <OpenRequest request={openRequest} justSent={send.isSuccess} />}
              {mode === 'notAllowed' && <NotAllowed />}
            </motion.div>
          </AnimatePresence>
        </Section>
      )}
    </div>
  )
}
