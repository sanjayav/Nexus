import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { FileText } from 'lucide-react'
import { EmptyState, Skeleton } from '../../ui'
import { isApiError } from '../../lib/http/client'
import PublicFrame from '../../components/public/PublicFrame'
import { usePublicLanguage } from '../../lib/reportLang'
import { usePublicReport } from './queries'
import PasswordGate from './public/PasswordGate'
import PublicDocument from './public/PublicDocument'
import Colophon from './public/Colophon'

/**
 * /public/report/:token — a published report behind a share link (no login).
 * Everything shown is the renderer input stored when the locked version was
 * published: the same chapters, figures and sign-off as the PDF. The server
 * enforces the link's expiry, revocation and optional password.
 */
export default function PublicReport() {
  const { t } = useTranslation()
  const { token = '' } = useParams<{ token: string }>()
  const [password, setPassword] = useState('')
  const [attempt, setAttempt] = useState(0)
  const q = usePublicReport(token, password, attempt)
  const data = q.data
  const { lang, setLang } = usePublicLanguage(data?.report.locale ?? null)
  const code = isApiError(q.error) ? q.error.code : null
  const gated = code === 'password_required' || code === 'password_invalid'
  const chip = (
    <>
      <FileText className="h-3.5 w-3.5" /> {t('reports.public.chip')}
    </>
  )
  const frame = (width: 'sm' | 'md' | 'lg', body: ReactNode) => (
    <PublicFrame chip={chip} lang={lang} onLangChange={setLang} market={data?.market ?? null} width={width}>
      {body}
    </PublicFrame>
  )

  if (q.isPending && attempt === 0) {
    return frame(
      'lg',
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">{t('reports.public.loading')}</span>
        <Skeleton height={220} rounded="lg" />
        <Skeleton height={360} rounded="lg" />
      </div>,
    )
  }
  if (gated || q.isPending) {
    return frame(
      'sm',
      <PasswordGate
        invalid={code === 'password_invalid'}
        busy={q.isPending}
        onSubmit={(p) => {
          setPassword(p)
          setAttempt((n) => n + 1)
        }}
      />,
    )
  }
  if (q.isError || !data) {
    const gone = isApiError(q.error) && q.error.status === 410
    return frame(
      'md',
      <div className="surface-paper rounded-[var(--radius-xl)]">
        <EmptyState
          variant="error"
          title={gone ? t('reports.public.goneTitle') : t('reports.public.notFoundTitle')}
          body={gone ? t('reports.public.goneBody') : t('reports.public.notFoundBody')}
        />
      </div>,
    )
  }
  return frame(
    'lg',
    <div className="space-y-12">
      <PublicDocument r={data.report} />
      <Colophon />
    </div>,
  )
}
