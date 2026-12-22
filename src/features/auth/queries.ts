/**
 * Auth feature — query keys and hooks (conventions: src/lib/queries/index.ts).
 */
import { useQuery } from '@tanstack/react-query'
import { auth as authApi } from '../../lib/api/auth'

export const authKeys = {
  providers: () => ['auth', 'providers'] as const,
}

/**
 * Sign-in methods this deployment can complete (GET /api/auth/providers).
 * Until the answer arrives, or if it fails, only e-mail + password is offered.
 */
export function useSignInProviders() {
  const q = useQuery({ queryKey: authKeys.providers(), queryFn: () => authApi.providers(), staleTime: 5 * 60_000 })
  return { phone: q.data?.phone === true }
}
