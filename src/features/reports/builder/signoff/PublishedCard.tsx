import { useTranslation } from 'react-i18next'
import { QRCodeSVG } from 'qrcode.react'
import { Download, FileText, ShieldCheck } from 'lucide-react'
import { Button, ButtonLink, HashValue, notify, SealCheck } from '../../../../ui'
import { useFmt } from '../../../../lib/fmt'
import { reportsApi, type ReportDetail, type VersionDto } from '../../api'
import { errorMessage } from '../../present'

/**
 * The published version: the seal, the stored files, and the public verify
 * link (also as a QR code, the same one printed on the PDF cover).
 */
export default function PublishedCard({
  v,
  artifact,
}: {
  v: VersionDto
  artifact: NonNullable<ReportDetail['artifact']>
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const verifyPath = `/verify/${artifact.verificationToken}`
  const fail = (e: unknown) => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) })

  return (
    <section
      aria-labelledby="pub-h"
      className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-brand-line)] bg-[var(--color-brand-soft)]"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <SealCheck size={28} label={t('reports.state.published')} />
        <div className="min-w-0">
          <h3 id="pub-h" className="text-small font-semibold text-[var(--text-primary)]">
            {t('reports.signoff.publishedTitle', { label: v.label })}
          </h3>
          <p className="text-caption text-[var(--text-secondary)]">
            {t('reports.signoff.publishedMeta', { date: f.dateTime(artifact.publishedAt) })}
          </p>
        </div>
      </div>
      <div className="space-y-4 bg-[var(--bg-primary)] px-4 py-4">
        <HashValue value={v.contentHash} caption={t('reports.signoff.contentHash')} testId="content-hash" />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() => void reportsApi.downloadArtifactPdf(artifact.id).catch(fail)}
          >
            {t('reports.signoff.downloadPdf')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<FileText className="h-3.5 w-3.5" />}
            onClick={() => void reportsApi.downloadArtifactDocx(artifact.id).catch(fail)}
          >
            {t('reports.files.word')}
          </Button>
        </div>
        <div className="flex items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-3">
          <div className="flex-shrink-0 rounded-[var(--radius-sm)] bg-white p-1.5" aria-hidden>
            <QRCodeSVG value={`${window.location.origin}${verifyPath}`} size={72} level="M" />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-caption text-[var(--text-secondary)]">{t('reports.signoff.verifyHint')}</p>
            <ButtonLink href={verifyPath} newTab size="xs" icon={<ShieldCheck className="h-3 w-3" />}>
              {t('reports.signoff.verify')}
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  )
}
