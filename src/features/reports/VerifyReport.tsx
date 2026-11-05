import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ShieldCheck, ShieldX, XCircle } from 'lucide-react'
import { useFmt } from '../../lib/fmt'
import { EmptyState, SealCheck, Skeleton } from '../../ui'
import { canonicalJson, sha256HexBrowser } from '../../../shared/reports/canonical'
import PublicFrame from './components/PublicFrame'
import { usePublicLanguage } from './components/reportLang'
import { publicReportsApi, type VerifyResult } from './api'
import { yearLabel } from './present'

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
  const [data, setData] = useState<VerifyResult | null>(null)
  const [local, setLocal] = useState<'pending' | 'match' | 'mismatch' | 'none'>('pending')
  const [error, setError] = useState<{ code: string; message: string } | null>(null)
  const { lang, setLang } = usePublicLanguage(data?.locale ?? null)

  const load = useCallback(() => {
    setData(null); setError(null); setLocal('pending')
    publicReportsApi.verify(token).then(async d => {
      setData(d)
      if (d.content && d.report) setLocal((await sha256HexBrowser(canonicalJson(d.content))) === d.report.contentHash ? 'match' : 'mismatch')
      else setLocal('none')
    }).catch(e => setError({ code: (e as { code?: string }).code ?? 'error', message: e instanceof Error ? e.message : '' }))
  }, [token])
  useEffect(() => { load() }, [load])

  const verified = !!data && data.verified && local !== 'mismatch'

  return (
    <PublicFrame chip={<><ShieldCheck className="w-3.5 h-3.5" /> {t('reports.verify.chip')}</>} lang={lang} onLangChange={setLang} market={data?.market ?? null}>
      {!data && !error && <div role="status" aria-busy="true" className="space-y-4"><Skeleton height={160} rounded="lg" /><Skeleton height={220} rounded="lg" /></div>}
      {error && (
        <div className="surface-paper">
          <EmptyState variant="error"
            title={error.code === 'not_found' ? t('reports.verify.unknownTitle') : t('reports.verify.errorTitle')}
            body={error.code === 'not_found' ? t('reports.verify.unknownBody') : t('reports.verify.errorBody')}
            onRetry={error.code === 'not_found' ? undefined : load} />
        </div>
      )}
      {data && <Result data={data} verified={verified} local={local} />}
    </PublicFrame>
  )
}

function Result({ data, verified, local }: { data: VerifyResult; verified: boolean; local: 'pending' | 'match' | 'mismatch' | 'none' }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const r = data.report
  return (
    <div className="space-y-5">
      <section className="surface-paper p-6 sm:p-8" aria-live="polite">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5">
          {verified
            ? <SealCheck size={56} label={t('reports.verify.verified')} />
            : <ShieldX className="w-14 h-14 text-[var(--status-danger)] flex-shrink-0" aria-hidden />}
          <div className="min-w-0">
            <div className={`text-small font-semibold ${verified ? 'text-[var(--status-success)]' : 'text-[var(--status-danger)]'}`} data-testid="verify-verdict">
              {verified ? t('reports.verify.verified') : t('reports.verify.failed')}
            </div>
            <h1 className="type-h1 text-[var(--text-primary)] mt-1 break-words">{data.organisation}</h1>
            <p className="type-body text-[var(--text-secondary)] mt-1">
              {r ? `${r.title} · ${r.label}` : t('reports.verify.legacy', { year: data.year ? yearLabel(data.year, i18n.language) : '—' })}
            </p>
            <p className="text-small text-[var(--text-tertiary)] mt-2">{t('reports.verify.publishedMeta', { date: f.dateTime(data.published.at), name: data.published.by ?? '—' })}</p>
          </div>
        </div>
      </section>

      <section className="surface-paper p-5 sm:p-6" aria-labelledby="checks-h">
        <h2 id="checks-h" className="type-h3 text-[var(--text-primary)] mb-3">{t('reports.verify.checksTitle')}</h2>
        <ul className="space-y-2">
          {data.checks.map(c => (
            <li key={c.key} className="flex items-start gap-2 text-small" data-testid={`check-${c.key}`}>
              {c.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-[var(--status-success)] flex-shrink-0" aria-label={t('reports.verify.pass')} /> : <XCircle className="w-4 h-4 mt-0.5 text-[var(--status-danger)] flex-shrink-0" aria-label={t('reports.verify.fail')} />}
              <span>{t(`reports.verify.check.${c.key}.${c.ok ? 'ok' : 'fail'}`)}</span>
            </li>
          ))}
          {local !== 'none' && (
            <li className="flex items-start gap-2 text-small" data-testid="check-browser">
              {local === 'match' ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-[var(--status-success)] flex-shrink-0" aria-hidden /> : local === 'mismatch' ? <XCircle className="w-4 h-4 mt-0.5 text-[var(--status-danger)] flex-shrink-0" aria-hidden /> : <span className="w-4" />}
              <span>{t(`reports.verify.browser.${local}`)}</span>
            </li>
          )}
        </ul>
      </section>

      <section className="surface-paper p-5 sm:p-6" aria-labelledby="facts-h">
        <h2 id="facts-h" className="type-h3 text-[var(--text-primary)] mb-3">{t('reports.verify.recordTitle')}</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-4 gap-y-2 text-small">
          <dt className="text-[var(--text-tertiary)]">{t('reports.verify.pdfHash')}</dt>
          <dd className="font-mono break-all">{data.pdf.sha256}</dd>
          {r && <>
            <dt className="text-[var(--text-tertiary)]">{t('reports.verify.contentHash')}</dt>
            <dd className="font-mono break-all">{r.contentHash}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('reports.verify.frozen')}</dt>
            <dd>{t('reports.verify.frozenValue', { label: r.candidateLabel, date: f.dateTime(r.frozenAt) })}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('reports.verify.signatures')}</dt>
            <dd>{r.signatures.length === 0 ? '—' : r.signatures.map(s => t('reports.verify.signature', { name: s.name ?? '—', date: f.dateTime(s.signedAt) })).join(t('reports.listSeparator'))}</dd>
            <dt className="text-[var(--text-tertiary)]">{t('reports.verify.board')}</dt>
            <dd>{r.board ? t('reports.verify.boardValue', { no: r.board.resolutionNo ?? '—', date: f.date(r.board.meetingDate) }) : '—'}</dd>
          </>}
          <dt className="text-[var(--text-tertiary)]">{t('reports.verify.anchor')}</dt>
          <dd>{data.anchor ? t('reports.verify.anchorValue', { date: data.anchor.anchoredAt ? f.dateTime(data.anchor.anchoredAt) : '—' }) : t('reports.verify.anchorNone')}</dd>
        </dl>
      </section>
    </div>
  )
}
