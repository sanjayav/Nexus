import { Navigate, useLocation } from 'react-router-dom'

/**
 * An old URL lands on its canonical route (routes.tsx `REDIRECTS`) with its
 * query string and hash intact, so deep links from e-mails and notifications
 * keep their meaning (`?open=`, `?tab=`, `?action=`).
 */
export default function RedirectTo({ to }: { to: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: to, search, hash }} replace />
}
