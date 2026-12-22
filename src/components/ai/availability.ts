/**
 * Whether AI can be used right now, from the server (GET /api/ai/assistant:
 * no model call, nothing consumed). One cached answer feeds the assistant
 * panel and every AI block, so they agree on "off", "not configured", "demo"
 * and "trial ended", and none of them offers an action the server will refuse.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ai, type AiAvailability } from '../../lib/api/ai'
import { ApiError } from '../../lib/http/client'
import { useAuth } from '../../lib/session'

/** Why AI cannot be used: the four refusals the server decides before any model call. */
export type AiGateReason = NonNullable<AiAvailability['reason']>

const GATE_REASONS: readonly AiGateReason[] = ['ai_disabled', 'ai_not_configured', 'demo_read_only', 'trial_expired']

/** The gate an API error means, if it is one (403 ai_disabled / demo_read_only, 402 trial_expired, 503 ai_not_configured). */
export function gateReasonOf(err: unknown): AiGateReason | null {
  if (!(err instanceof ApiError)) return null
  return GATE_REASONS.find((r) => r === err.code) ?? null
}

export const aiAvailabilityKey = (language: string) => ['ai', 'availability', language] as const

export function useAiAvailability(enabled = true) {
  const { i18n } = useTranslation()
  const { isAuthenticated } = useAuth()
  return useQuery({
    queryKey: aiAvailabilityKey(i18n.language),
    queryFn: ({ signal }) => ai.availability(signal),
    enabled: enabled && isAuthenticated,
    staleTime: 60_000,
    retry: 1,
  })
}

export interface AiFeatureState {
  /** `checking` until the server has answered; `unknown` when it could not be asked. */
  status: 'checking' | 'ready' | 'off' | 'unknown'
  reason: AiGateReason | null
  /** The statutory label text, in the user's language. */
  label: string | null
  /** The session is the shared public demo. */
  demo: boolean
  /** Record a refusal the server gave to a real call (it is the authority). */
  refuse: (reason: AiGateReason) => void
}

/**
 * Availability for one kind of feature. `assistant` is the read-only
 * assistant, which a deployment may open to the public demo; `generate` is
 * everything that drafts, extracts or summarises, which the demo never gets.
 */
export function useAiFeature(kind: 'assistant' | 'generate', enabled = true): AiFeatureState {
  const { i18n } = useTranslation()
  const qc = useQueryClient()
  const q = useAiAvailability(enabled)
  const refuse = useCallback(
    (reason: AiGateReason) => {
      qc.setQueryData<AiAvailability>(aiAvailabilityKey(i18n.language), (prev) => ({
        available: false,
        reason,
        demo: prev?.demo ?? reason === 'demo_read_only',
        provider: null,
        model: null,
        supports: { pdf: false, images: false, streaming: false },
        budgetRemaining: null,
        locale: prev?.locale ?? (i18n.language.startsWith('zh') ? 'zh' : 'en'),
        ai_label: prev?.ai_label ?? '',
      }))
    },
    [qc, i18n.language],
  )
  const d = q.data
  if (!d) return { status: q.isError ? 'unknown' : 'checking', reason: null, label: null, demo: false, refuse }
  const label = d.ai_label || null
  if (!d.available) return { status: 'off', reason: d.reason ?? 'ai_disabled', label, demo: d.demo, refuse }
  if (d.demo && kind === 'generate') return { status: 'off', reason: 'demo_read_only', label, demo: true, refuse }
  return { status: 'ready', reason: null, label, demo: d.demo, refuse }
}
