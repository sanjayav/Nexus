import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Download, ExternalLink, Share2 } from 'lucide-react'
import { ConfirmSheet, EmptyState, notify } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { reportsApi, type ArtifactDto } from '../api'
import { errorMessage, yearLabel } from '../present'

/**
 * Files published from locked report versions. Every download is the stored
 * render of a frozen version (PDF), or rendered from the renderer input that
 * was stored with it (Word, iXBRL); the verify link recomputes the hashes.
 */
export default function PublishedFiles({ artifacts }: { artifacts: ArtifactDto[] }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const [share, setShare] = useState<ArtifactDto | null>(null)
  const run = (p: Promise<unknown>) => p.catch(e => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))
  if (artifacts.length === 0) {
    return <EmptyState framed density="compact" art="published" title={t('reports.files.emptyTitle')} body={t('reports.files.emptyBody')} />
  }
  const iconBtn = 'w-9 h-9 inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
  const textBtn = 'h-9 px-2.5 inline-flex items-center gap-1 rounded-[var(--radius-md)] text-caption font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
  const actions = (a: ArtifactDto) => (
    <div className="inline-flex flex-wrap items-center gap-0.5">
      <a href={`/verify/${a.verification_token}`} target="_blank" rel="noreferrer" className={iconBtn} title={t('reports.files.verify')} aria-label={t('reports.files.verify')}>
        <ExternalLink className="w-4 h-4" />
      </a>
      <button type="button" className={textBtn} onClick={() => void run(reportsApi.downloadArtifactPdf(a.id))}><Download className="w-3.5 h-3.5" />PDF</button>
      <button type="button" className={textBtn} onClick={() => void run(reportsApi.downloadArtifactDocx(a.id))}>{t('reports.files.word')}</button>
      <button type="button" className={textBtn} onClick={() => void run(reportsApi.downloadArtifactIxbrl(a.id))}>iXBRL</button>
      <button type="button" className={iconBtn} onClick={() => setShare(a)} title={t('reports.files.share')} aria-label={t('reports.files.share')}><Share2 className="w-4 h-4" /></button>
    </div>
  )
  return (
    <>
      <ul className="surface-paper divide-y divide-[var(--border-subtle)]">
        {artifacts.map(a => (
          <li key={a.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3 lg:justify-between">
            <div className="min-w-0">
              <div className="type-small font-semibold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                <span>{a.report_title ?? t('reports.files.legacyTitle', { year: a.period_year ? yearLabel(a.period_year, i18n.language) : '—', framework: a.framework_id.toUpperCase() })}</span>
                {a.label && <span className="font-mono text-caption text-[var(--text-secondary)]">{a.label}</span>}
                {a.locale === 'zh-Hant' && <span className="chip" lang="zh-HK">{t('reports.files.hantEdition')}</span>}
                {a.anchored_at && <BadgeCheck className="w-3.5 h-3.5 text-[var(--status-success)]" aria-label={t('reports.files.anchored')} />}
              </div>
              <div className="text-caption text-[var(--text-tertiary)] mt-0.5">{t('reports.files.meta', { date: f.dateTime(a.published_at), name: a.published_by_name ?? '—' })}</div>
              <div className="text-caption font-mono text-[var(--text-secondary)] mt-1 truncate" title={a.pdf_sha256}>PDF SHA-256 {a.pdf_sha256}</div>
            </div>
            {actions(a)}
          </li>
        ))}
      </ul>
      {share && <ShareSheet artifact={share} onClose={() => setShare(null)} />}
    </>
  )
}

/** Public share link for a published file. The password is never round-tripped (bcrypt on the server). */
function ShareSheet({ artifact, onClose }: { artifact: ArtifactDto; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const [days, setDays] = useState(30)
  const [password, setPassword] = useState('')
  const [result, setResult] = useState<{ url: string; expires_at: string | null } | null>(null)
  const [open, setOpen] = useState(true)
  const generated = useRef(false)
  const close = (o: boolean) => {
    if (o) return
    if (generated.current) { generated.current = false; return }
    setOpen(false)
    setTimeout(onClose, 260)
  }
  const input = 'w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)] outline-none focus:border-[var(--border-focus)]'
  if (!result) {
    return (
      <ConfirmSheet
        open={open}
        onOpenChange={close}
        title={t('publishing.share.title')}
        description={t('publishing.share.intro')}
        confirmLabel={t('publishing.share.generate')}
        cancelLabel={t('publishing.share.cancel')}
        onConfirm={async () => {
          const r = await reportsApi.createShareLink({ artifact_id: artifact.id, expires_in_days: days > 0 ? days : undefined, password: password || undefined })
          generated.current = true
          setResult({ url: `${window.location.origin}${r.url}`, expires_at: r.expires_at })
        }}
      >
        <div className="space-y-3.5">
          <label className="block">
            <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('publishing.share.expires')}</span>
            <input type="number" min={0} max={365} value={days} onChange={e => setDays(Number(e.target.value))} className={input} />
          </label>
          <label className="block">
            <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('publishing.share.password')}</span>
            <input type="text" value={password} onChange={e => setPassword(e.target.value)} placeholder={t('publishing.share.passwordPlaceholder')} autoComplete="off" className={input} />
          </label>
        </div>
      </ConfirmSheet>
    )
  }
  return (
    <ConfirmSheet
      open={open}
      onOpenChange={close}
      title={t('publishing.share.ready')}
      description={t('publishing.share.readyBody')}
      confirmLabel={t('publishing.share.copyAndClose')}
      cancelLabel={t('publishing.share.done')}
      onConfirm={async () => {
        try { await navigator.clipboard.writeText(result.url); notify.success(t('publishing.share.copied')) } catch { notify.info(t('publishing.assuranceRow.copyManually')) }
      }}
    >
      <div className="space-y-2">
        <code className="block font-mono text-caption text-[var(--color-brand-strong)] bg-[var(--bg-secondary)] px-3 py-2.5 rounded-[var(--radius-md)] break-all">{result.url}</code>
        {result.expires_at && <div className="text-caption text-[var(--text-tertiary)]">{t('publishing.share.expiresOn', { date: f.dateTime(result.expires_at) })}</div>}
        {password && <div className="text-caption text-[var(--text-tertiary)]">{t('publishing.share.passwordActive')}</div>}
      </div>
    </ConfirmSheet>
  )
}
