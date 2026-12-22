import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence } from 'framer-motion'
import { Plus } from 'lucide-react'
import { Button, ConfirmSheet, PageHeader, SkeletonTable, StateBoundary, notify, useConfirm } from '../../ui'
import { errorMessage } from '../../lib/http/client'
import SecretReveal from './components/SecretReveal'
import ScopeTag from '../../components/shared/ScopeTag'
import ApiKeyTable from './api-keys/ApiKeyTable'
import CreateApiKeyForm, { type CreateKeyDraft } from './api-keys/CreateApiKeyForm'
import type { ApiKey, ApiKeyCreated } from './api'
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from './queries'

// Scope identifiers are API values — shown verbatim (monospace), never translated.
const DEFAULT_SCOPES = [
  'data.view',
  'data.upload',
  'data.approve',
  'reports.view',
  'reports.create',
  'analytics.view',
  'workflow.view',
]

/**
 * API keys — programmatic tokens for pipelines, BI tools and ERP push
 * connectors. One primary action (generate), the one-time secret reveal,
 * then every issued key with revoke on hover.
 */
export default function ApiKeys() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const keysQuery = useApiKeys()
  const createKey = useCreateApiKey()
  const revokeKey = useRevokeApiKey()
  const keys = keysQuery.data?.keys ?? []
  const serverScopes = keysQuery.data?.standardScopes
  const scopes = serverScopes?.length ? serverScopes : DEFAULT_SCOPES
  const [sheetOpen, setSheetOpen] = useState(false)
  const [created, setCreated] = useState<ApiKeyCreated | null>(null)
  const [draft, setDraft] = useState<CreateKeyDraft>({ name: '', scopes: new Set(['data.view']), expiresInDays: '' })
  const [nameInvalid, setNameInvalid] = useState(false)

  const openCreate = () => {
    // Default to read-only data access; fall back to the first scope the server offers.
    setDraft({
      name: '',
      scopes: new Set([scopes.includes('data.view') ? 'data.view' : (scopes[0] ?? 'data.view')]),
      expiresInDays: '',
    })
    setNameInvalid(false)
    setSheetOpen(true)
  }

  // Throwing keeps the sheet open and shows the message inside it.
  const create = async () => {
    if (!draft.name.trim()) {
      setNameInvalid(true)
      throw new Error(t('apiKeys.errors.nameRequired'))
    }
    if (draft.scopes.size === 0) throw new Error(t('apiKeys.errors.pickScope'))
    const days = draft.expiresInDays ? Number(draft.expiresInDays) : undefined
    const result = await createKey.mutateAsync({
      name: draft.name.trim(),
      scopes: Array.from(draft.scopes),
      expiresInDays: days && Number.isFinite(days) ? days : undefined,
    })
    setCreated(result)
    notify.success(t('apiKeys.toast.created', { name: result.key.name }))
  }

  const revoke = async (k: ApiKey) => {
    const ok = await confirm({
      title: t('apiKeys.revokeSheet.title', { name: k.name }),
      description: t('apiKeys.confirmRevoke'),
      confirmLabel: t('apiKeys.revokeSheet.confirm'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await revokeKey.mutateAsync(k.id)
      notify.success(t('apiKeys.toast.revoked', { name: k.name }))
    } catch (e) {
      notify.error(t('apiKeys.errors.revoke'), { description: errorMessage(e) })
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('apiKeys.title')}
        description={t('apiKeys.subtitle')}
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            {t('apiKeys.generateKey')}
          </Button>
        }
      />

      <AnimatePresence initial={false}>
        {created && (
          <SecretReveal
            key={created.key.id}
            title={t('apiKeys.reveal.title', { name: created.key.name })}
            warning={t('apiKeys.reveal.warning')}
            token={created.token}
            tokenLabel={t('apiKeys.reveal.tokenLabel')}
            copyLabel={t('apiKeys.reveal.copy')}
            copiedLabel={t('apiKeys.reveal.copied')}
            copyFailedLabel={t('apiKeys.reveal.copyFailed')}
            doneLabel={t('apiKeys.reveal.dismiss')}
            onDone={() => setCreated(null)}
            meta={
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span>{t('apiKeys.reveal.scopesLabel')}</span>
                {created.key.scopes.length ? (
                  created.key.scopes.map((s) => <ScopeTag key={s}>{s}</ScopeTag>)
                ) : (
                  <span>—</span>
                )}
              </span>
            }
          />
        )}
      </AnimatePresence>

      <StateBoundary
        loading={keysQuery.isPending}
        error={keysQuery.error}
        hasData={keysQuery.data !== undefined}
        onRetry={() => void keysQuery.refetch()}
        empty={keysQuery.isSuccess && keys.length === 0}
        skeleton={<SkeletonTable rows={4} cols={6} framed />}
        errorState={{ title: t('apiKeys.errors.loadTitle'), body: t('apiKeys.errors.loadBody') }}
        emptyState={{
          art: 'connect',
          title: t('apiKeys.table.emptyTitle'),
          body: t('apiKeys.table.emptyBody'),
          cta: { label: t('apiKeys.generateKey'), onClick: openCreate, icon: <Plus className="h-3.5 w-3.5" /> },
          framed: true,
        }}
      >
        {() => (
          <ApiKeyTable
            keys={keys}
            revokingId={revokeKey.isPending ? revokeKey.variables : null}
            onRevoke={(k) => void revoke(k)}
          />
        )}
      </StateBoundary>

      <ConfirmSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t('apiKeys.modal.title')}
        description={t('apiKeys.modal.intro')}
        confirmLabel={t('apiKeys.modal.generate')}
        cancelLabel={t('apiKeys.modal.cancel')}
        onConfirm={create}
        size="lg"
      >
        <CreateApiKeyForm
          draft={draft}
          nameInvalid={nameInvalid}
          scopes={scopes}
          onChange={(next) => {
            setDraft(next)
            if (next.name.trim()) setNameInvalid(false)
          }}
        />
      </ConfirmSheet>
    </div>
  )
}
