import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, FileText, Lock } from 'lucide-react'
import { useFmt } from '../../lib/fmt'
import Button from '../../ui/Button'
import { EmptyState, Skeleton } from '../../ui'
import PublicFrame from './components/PublicFrame'
import { usePublicLanguage } from './components/reportLang'
import { publicReportsApi, type PublicReportResult } from './api'

/**
 * /public/report/:token — a published report behind a share link (no login).
 * Everything shown is the renderer input stored when the locked version was
 * published: the same chapters, figures and sign-off as the PDF. The server
 * enforces the link's expiry, revocation and optional password.
 */
export default function PublicReport() {
  const { t } = useTranslation()
  const f = useFmt()
  const { token = '' } = useParams<{ token: string }>()
  const [data, setData] = useState<PublicReportResult | null>(null)
  const [failure, setFailure] = useState<{ status: number; code: string } | null>(null)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [loading, setLoading] = useState(true)
  const { lang, setLang } = usePublicLanguage(data?.report.locale ?? null)

  const load = useCallback(async (p?: string) => {
    setLoading(true)
    try {
      setData(await publicReportsApi.publicReport(token, p))
      setNeedsPassword(false); setFailure(null)
    } catch (e) {
      const err = e as { status: number; code: string }
      if (err.code === 'password_required' || err.code === 'password_invalid') { setNeedsPassword(true); setFailure(err.code === 'password_invalid' ? err : null) }
      else setFailure(err)
    } finally { setLoading(false) }
  }, [token])
  useEffect(() => { void load() }, [load])

  const chip = <><FileText className="w-3.5 h-3.5" /> {t('reports.public.chip')}</>
  const market = data?.market ?? null
  if (loading && !data) return <PublicFrame chip={chip} lang={lang} onLangChange={setLang} market={null} width="lg"><Skeleton height={360} rounded="lg" /></PublicFrame>

  if (needsPassword) {
    return (
      <PublicFrame chip={chip} lang={lang} onLangChange={setLang} market={market} width="sm">
        <form onSubmit={e => { e.preventDefault(); if (password) void load(password) }} className="surface-paper max-w-md mx-auto p-6 sm:p-8 space-y-4">
          <Lock className="w-6 h-6 text-[var(--color-brand-strong)]" aria-hidden />
          <h1 className="type-h2 text-[var(--text-primary)]">{t('reports.public.passwordTitle')}</h1>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} aria-label={t('reports.public.password')} autoFocus
            className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small" />
          {failure?.code === 'password_invalid' && <p role="alert" className="text-small text-[var(--status-danger)]">{t('reports.public.passwordInvalid')}</p>}
          <Button type="submit" variant="primary" fullWidth>{t('reports.public.open')}</Button>
        </form>
      </PublicFrame>
    )
  }

  if (failure || !data) {
    const gone = failure?.status === 410
    return (
      <PublicFrame chip={chip} lang={lang} onLangChange={setLang} market={market}>
        <div className="surface-paper">
          <EmptyState variant="error" title={gone ? t('reports.public.goneTitle') : t('reports.public.notFoundTitle')} body={gone ? t('reports.public.goneBody') : t('reports.public.notFoundBody')} />
        </div>
      </PublicFrame>
    )
  }

  const r = data.report
  let lastChapter = ''
  return (
    <PublicFrame chip={chip} lang={lang} onLangChange={setLang} market={market} width="lg">
      <article className="surface-paper p-6 sm:p-10" lang={r.locale === 'zh' ? 'zh-CN' : 'en'}>
        <div className="text-caption text-[var(--text-tertiary)]">{r.organisation}</div>
        <h1 className="type-h1 text-[var(--text-primary)] mt-1">{r.title ?? r.organisation}</h1>
        <p className="text-small text-[var(--text-tertiary)] mt-2">{t('reports.public.meta', { date: f.date(r.publishedAt), label: r.signoff?.versionLabel ?? '' })}</p>
        <a href={`/verify/${r.verificationToken}`} className="inline-flex items-center gap-1 mt-2 text-small font-semibold text-[var(--color-brand-strong)] hover:underline">
          {t('reports.public.verify')}<ArrowUpRight className="w-3.5 h-3.5" />
        </a>
        {!r.snapshotAvailable && <p className="mt-6 text-small text-[var(--text-secondary)]">{t('reports.public.noSnapshot')}</p>}
        {r.sections ? (
          <div className="mt-8 space-y-6">
            {r.sections.map(s => {
              const showChapter = s.chapter !== lastChapter
              lastChapter = s.chapter
              return (
                <section key={s.number}>
                  {showChapter && <h2 className="type-h2 text-[var(--text-primary)] mt-4 mb-3">{s.chapter}</h2>}
                  <h3 className="type-h3 text-[var(--text-primary)] mb-2">{s.number} {s.title}</h3>
                  {s.paragraphs.map((p, i) => p.type === 'h'
                    ? <h4 key={i} className="font-semibold mt-3 mb-1">{p.text}</h4>
                    : <p key={i} className="type-body leading-relaxed mb-3">{p.text}</p>)}
                </section>
              )
            })}
          </div>
        ) : (
          r.narratives.map(n => (
            <section key={n.gri_code + n.line_item} className="mt-6">
              <h3 className="type-h3 text-[var(--text-primary)]">{n.gri_code} · {n.line_item}</h3>
              <p className="type-body leading-relaxed mt-1 whitespace-pre-line">{n.body}</p>
            </section>
          ))
        )}
        {r.metrics.length > 0 && (
          <section className="mt-10" aria-labelledby="kpi-h">
            <h2 id="kpi-h" className="type-h2 text-[var(--text-primary)] mb-3">{t('reports.public.kpi')}</h2>
            <table className="data-table w-full">
              <thead><tr><th>{t('reports.public.colItem')}</th><th className="text-right">{t('reports.public.colValue')}</th><th>{t('reports.public.colUnit')}</th></tr></thead>
              <tbody>
                {r.metrics.map((m, i) => (
                  <tr key={i}><td>{m.line_item}</td><td className="text-right tabular-nums">{m.display ?? f.number(m.value)}</td><td>{m.unit ?? ''}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {r.signoff && (
          <section className="mt-10 text-small text-[var(--text-secondary)] space-y-1" aria-labelledby="so-h">
            <h2 id="so-h" className="type-h3 text-[var(--text-primary)] mb-2">{t('reports.public.signoff')}</h2>
            <p className="font-mono break-all">{t('reports.public.contentHash', { hash: r.signoff.contentHash })}</p>
            {r.signoff.signatures.map(s => <p key={s.name + s.signedAt}>{t('reports.verify.signature', { name: s.name, date: f.dateTime(s.signedAt) })}</p>)}
            {r.signoff.board && <p>{t('reports.verify.boardValue', { no: r.signoff.board.resolutionNo, date: f.date(r.signoff.board.meetingDate) })}</p>}
          </section>
        )}
      </article>
    </PublicFrame>
  )
}
