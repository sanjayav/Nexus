/**
 * Auth feature — query keys and hooks (conventions: src/lib/queries/index.ts).
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { auth as authApi } from '../../lib/api/auth'

export const authKeys = {
  providers: () => ['auth', 'providers'] as const,
  /** Persona role labels come in the request's language. */
  publicDemo: (lang: string) => ['auth', 'public-demo', lang] as const,
}

/**
 * Sign-in methods this deployment can complete (GET /api/auth/providers).
 * Until the answer arrives, or if it fails, only e-mail + password is offered.
 */
export function useSignInProviders() {
  const q = useQuery({ queryKey: authKeys.providers(), queryFn: () => authApi.providers(), staleTime: 5 * 60_000 })
  return { phone: q.data?.phone === true }
}

/**
 * The public demo (GET /api/auth/demo): whether the sign-in page offers
 * "Explore the demo workspace", and its personas. Hidden until the answer
 * arrives, and when it fails.
 */
export function usePublicDemo() {
  const { i18n } = useTranslation()
  const lang = i18n.language.startsWith('zh') ? 'zh' : 'en'
  const q = useQuery({
    queryKey: authKeys.publicDemo(lang),
    queryFn: () => authApi.publicDemo(),
    staleTime: 5 * 60_000,
  })
  return { enabled: q.data?.enabled === true, personas: q.data?.personas ?? [] }
}
