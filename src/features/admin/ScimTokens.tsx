import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence } from 'framer-motion'
import { Plus } from 'lucide-react'
import { Button, PageHeader, Section, Select, SkeletonTable, StateBoundary, notify, useConfirm } from '../../ui'
import { errorMessage } from '../../lib/http/client'
import SecretReveal from './components/SecretReveal'
import ScimTokenTable from './scim/ScimTokenTable'
import IdpSetupGuide from './scim/IdpSetupGuide'
import type { ScimToken, ScimTokenCreated } from './api'
import { useCreateScimToken, useRevokeScimToken, useScimTokens } from './queries'

// Role slugs are API values; display labels come from scim.roles.<slug>.
const ROLE_OPTIONS = ['viewer', 'analyst', 'team-lead', 'auditor']

/**
 * SCIM provisioning — issue the bearer token an identity provider uses to
 * sync people into this organisation, see the tokens in use, and the
 * values to paste into Azure AD or Okta.
 */
export default function ScimTokens() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const roleLabel = (slug: string) => t(`scim.roles.${slug}`, { defaultValue: slug })
  const tokensQuery = useScimTokens()
  const createToken = useCreateScimToken()
  const revokeToken = useRevokeScimToken()
  const tokens = tokensQuery.data ?? []
  const [defaultRole, setDefaultRole] = useState('viewer')
  const [created, setCreated] = useState<ScimTokenCreated | null>(null)

  const create = async () => {
    try {
      setCreated(await createToken.mutateAsync(defaultRole))
      notify.success(t('scim.toast.created'))
    } catch (e) {
      notify.error(t('scim.errors.create'), { description: errorMessage(e) })
    }
  }

  const revoke = async (tok: ScimToken) => {
    const ok = await confirm({
      title: t('scim.revokeSheet.title', { prefix: tok.prefix }),
      description: t('scim.confirmRevoke'),
      confirmLabel: t('scim.revokeSheet.confirm'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await revokeToken.mutateAsync(tok.id)
      notify.success(t('scim.toast.revoked', { prefix: tok.prefix }))
    } catch (e) {
      notify.error(t('scim.errors.revoke'), { description: errorMessage(e) })
    }
  }

  const scimBaseUrl = `${window.location.origin}/api/scim/v2`

  return (
    <div className="space-y-10">
      <PageHeader title={t('scim.title')} description={t('scim.subtitle')} />

      <AnimatePresence initial={false}>
        {created && (
          <SecretReveal
            key={created.id}
            title={t('scim.reveal.title')}
            warning={t('scim.reveal.body')}
            token={created.token}
            tokenLabel={t('scim.reveal.tokenLabel')}
            copyLabel={t('scim.reveal.copy')}
            copiedLabel={t('scim.reveal.copied')}
            copyFailedLabel={t('scim.reveal.copyFailed')}
            doneLabel={t('scim.reveal.dismiss')}
            onDone={() => setCreated(null)}
            meta={t('scim.reveal.role', { role: roleLabel(created.defaultRoleSlug) })}
          />
        )}
      </AnimatePresence>

      <Section title={t('scim.generate.heading')} description={t('scim.generate.intro')}>
        <div className="surface-paper flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:p-5">
          <Select
            label={t('scim.generate.defaultRole')}
            value={defaultRole}
            onChange={(e) => setDefaultRole(e.target.value)}
            options={ROLE_OPTIONS.map((r) => ({ value: r, label: roleLabel(r) }))}
            className="sm:w-[260px]"
          />
          <Button onClick={() => void create()} loading={createToken.isPending} icon={<Plus className="h-4 w-4" />}>
            {t('scim.generate.button')}
          </Button>
        </div>
      </Section>

      <Section title={t('scim.table.heading')}>
        <StateBoundary
          loading={tokensQuery.isPending}
          error={tokensQuery.error}
          hasData={tokensQuery.data !== undefined}
          onRetry={() => void tokensQuery.refetch()}
          empty={tokensQuery.isSuccess && tokens.length === 0}
          skeleton={<SkeletonTable rows={3} cols={5} framed />}
          errorState={{ title: t('scim.errors.loadTitle'), body: t('scim.errors.loadBody') }}
          emptyState={{
            art: 'connect',
            title: t('scim.table.emptyTitle'),
            body: t('scim.table.emptyBody'),
            framed: true,
          }}
        >
          {() => (
            <ScimTokenTable
              tokens={tokens}
              revokingId={revokeToken.isPending ? revokeToken.variables : null}
              roleLabel={roleLabel}
              onRevoke={(tok) => void revoke(tok)}
            />
          )}
        </StateBoundary>
      </Section>

      <Section title={t('scim.setup.heading')} description={t('scim.setup.intro')}>
        <IdpSetupGuide baseUrl={scimBaseUrl} />
      </Section>
    </div>
  )
}
