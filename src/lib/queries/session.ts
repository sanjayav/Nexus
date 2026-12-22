import { queryOptions } from '@tanstack/react-query'
import { auth } from '../api/auth'
import { queryKeys } from './keys'

/** GET /api/auth/me — the session payload (user, permissions, scope, subscription). */
export const meQuery = queryOptions({
  queryKey: queryKeys.session.me(),
  queryFn: () => auth.me(),
  staleTime: 60_000,
})
