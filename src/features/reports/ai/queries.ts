/**
 * AI drafting — the draft mutation and the truthful availability state
 * (organisation switch first, then deployment configuration).
 */
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ai, isAiDisabledError } from '../../../lib/api/ai'
import { isUnconfiguredError } from '../../../lib/http/client'
import { aiProviderLabel } from '../../../lib/aiProviderLabel'
import { integrationMissing, useIntegrationStatus } from '../../../lib/integrations'
import { useOrgMarket } from '../../../lib/queries'
import type { DraftTone } from './catalogue'
import { draftFramework } from './insert'

export type DisabledReason = 'organisation' | 'deployment'

export interface DraftRequest {
  framework: string
  section: string
  tone: DraftTone
}

export function useDraftNarrative() {
  return useMutation({
    mutationFn: (req: DraftRequest) =>
      ai.draft({ action: 'draft', framework: draftFramework(req.framework), section: req.section, tone: req.tone }),
  })
}

/** Which "AI is off" an error means, if any (403 ai_disabled / 503 not configured). */
export function disabledReasonOf(err: unknown): DisabledReason | null {
  if (isAiDisabledError(err)) return 'organisation'
  if (isUnconfiguredError(err)) return 'deployment'
  return null
}

export interface AiAvailability {
  /** Settings or the health probe are still loading. */
  checking: boolean
  disabledReason: DisabledReason | null
  providerLabel: string
  model: string | null
}

/**
 * The organisation's AI switch, then the deployment's provider config. An
 * unreachable health probe is unknown, not "missing" — the draft endpoint
 * then answers truthfully and `serverSaid` carries that answer.
 */
export function useAiAvailability(serverSaid: DisabledReason | null): AiAvailability {
  const { t } = useTranslation()
  const market = useOrgMarket()
  const integrations = useIntegrationStatus()
  const orgAi = market.settings?.ai ?? null
  const deploymentMissing = orgAi ? !orgAi.configured : integrationMissing(integrations, 'ai')
  const disabledReason: DisabledReason | null =
    serverSaid ??
    (market.loading
      ? null
      : !market.aiEnabled
        ? (market.aiDisabledReason ?? 'organisation')
        : deploymentMissing
          ? 'deployment'
          : null)
  return {
    checking: market.loading || (!orgAi && integrations.loading),
    disabledReason,
    providerLabel: (orgAi && aiProviderLabel(t, orgAi)) || t('aiReport.provider.default'),
    model: orgAi?.model ?? null,
  }
}
