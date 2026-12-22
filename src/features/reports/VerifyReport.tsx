import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ShieldCheck } from 'lucide-react'
import { EmptyState, Skeleton } from '../../ui'
import { isApiError } from '../../lib/http/client'
import PublicFrame from '../../components/public/PublicFrame'
import { usePublicLanguage } from '../../lib/reportLang'
import { useBrowserRecompute, useVerification } from './queries'
import VerdictHero from './public/VerdictHero'
import VerifyChecks from './public/VerifyChecks'
import VerifyRecord from './public/VerifyRecord'
import Colophon from './public/Colophon'

/**
 * /verify/:token — public, no login. The server recomputes the PDF hash, the
 * content hash of the frozen version and checks every signature against it;
 * this page then recomputes the content hash again in the reader's own
 * browser, so the verdict does not rest on the server alone. Any mismatch
 * shows as 核验未通过 with the failing check named.
 */
export default function VerifyReport() {
  const { t } = useTranslation()
  const { token = '' } = useParams<{ token: string }>()
  const q = useVerification(token)
  const browser = useBrowserRecompute(q.data)
  const { lang, setLang } = usePublicLanguage(q.data?.locale ?? null)
  const local = browser.data ?? 'pending'
  const data = q.data
  const verified = !!data && data.verified && local !== 'mismatch'
  const unknown = isApiError(q.error) && q.error.code === 'not_found'

  return (
    <PublicFrame
      chip={
        <>
          <ShieldCheck className="h-3.5 w-3.5" /> {t('reports.verify.chip')}
        </>
      }
      lang={lang}
      onLangChange={setLang}
      market={data?.market ?? null}
    >
      {q.isPending && (
        <div role="status" aria-busy="true" className="space-y-6">
          <span className="sr-only">{t('reports.verify.checking')}</span>
          <Skeleton height={300} rounded="lg" />
          <Skeleton height={200} rounded="lg" />
        </div>
      )}
      {q.isError && (
        <div className="surface-paper rounded-[var(--radius-xl)]">
          <EmptyState
            variant="error"
            title={unknown ? t('reports.verify.unknownTitle') : t('reports.verify.errorTitle')}
            body={unknown ? t('reports.verify.unknownBody') : t('reports.verify.errorBody')}
            onRetry={unknown ? undefined : () => void q.refetch()}
          />
        </div>
      )}
      {data && (
        <div className="space-y-10">
          <VerdictHero data={data} verified={verified} />
          <VerifyChecks checks={data.checks} local={local} />
          <VerifyRecord data={data} />
          <Colophon />
        </div>
      )}
    </PublicFrame>
  )
}
