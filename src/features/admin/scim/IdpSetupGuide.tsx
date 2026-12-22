import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyButton } from '../components/SecretReveal'

/**
 * How to connect an identity provider: the base URL to paste, how it
 * authenticates, what it supports, and where the fields live in Azure AD
 * and Okta.
 */
export default function IdpSetupGuide({ baseUrl }: { baseUrl: string }) {
  const { t } = useTranslation()
  return (
    <ol className="surface-paper divide-y divide-[var(--border-subtle)]">
      <Step n={1} title={t('scim.setup.baseUrl')}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <code
            data-testid="scim-base-url"
            className="min-w-0 flex-1 select-all break-all rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 font-mono text-small text-[var(--text-primary)]"
          >
            {baseUrl}
          </code>
          <CopyButton
            value={baseUrl}
            label={t('scim.setup.copyUrl')}
            copiedLabel={t('scim.reveal.copied')}
            failedLabel={t('scim.reveal.copyFailed')}
          />
        </div>
      </Step>
      <Step n={2} title={t('scim.setup.authentication')}>
        {t('scim.setup.authBody')}
      </Step>
      <Step n={3} title={t('scim.setup.endpoints')}>
        <ul className="space-y-1.5">
          <li>
            <Code>GET /ServiceProviderConfig</Code> · <Code>GET /ResourceTypes</Code> · <Code>GET /Schemas</Code>
          </li>
          <li>
            <Code>GET, POST /Users</Code> {t('scim.setup.filterBy')} <Code>userName eq</Code> /{' '}
            <Code>externalId eq</Code>
            {t('scim.setup.filterClose')}
          </li>
          <li>
            <Code>GET, PUT, PATCH, DELETE /Users/{'{id}'}</Code> {t('scim.setup.softDelete')}
          </li>
        </ul>
      </Step>
      <li className="grid gap-4 px-4 py-4 sm:px-5 md:grid-cols-2">
        <Provider title={t('scim.setup.azureTitle')} body={t('scim.setup.azureBody')} />
        <Provider title={t('scim.setup.oktaTitle')} body={t('scim.setup.oktaBody')} />
      </li>
    </ol>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 px-4 py-4 sm:px-5">
      <span
        aria-hidden
        className="mt-px flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--bg-tertiary)] text-caption font-medium tabular-nums text-[var(--text-secondary)]"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
        <div className="mt-1.5 max-w-[75ch] text-small text-[var(--text-secondary)]">{children}</div>
      </div>
    </li>
  )
}

function Provider({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] p-4">
      <h3 className="text-small font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 text-small text-[var(--text-secondary)]">{body}</p>
    </div>
  )
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-1.5 py-0.5 font-mono text-caption text-[var(--text-primary)]">
      {children}
    </code>
  )
}
