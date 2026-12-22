import { useMemo, type ReactNode } from 'react'
import { compileRoutes, RouteTableContext } from './routeAccess'

/** Injects the SPA's served route paths for useCanOpen() (see ./routeAccess). */
export function RouteTableProvider({ paths, children }: { paths: readonly string[]; children: ReactNode }) {
  const patterns = useMemo(() => compileRoutes(paths), [paths])
  return <RouteTableContext.Provider value={patterns}>{children}</RouteTableContext.Provider>
}
