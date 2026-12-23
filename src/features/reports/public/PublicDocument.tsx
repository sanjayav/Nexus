import { useTranslation } from 'react-i18next'
import { QRCodeSVG } from 'qrcode.react'
import { ShieldCheck } from 'lucide-react'
import { HashValue, SealCheck, Table, TableFrame, Td, Th } from '../../../ui'
import { chem, useFmt } from '../../../lib/fmt'
import type { PublicReportResult } from '../api'
import { chapterRepeatsTitle, groupByChapter } from '../present'

type Report = PublicReportResult['report']

/**
 * A published report as a typeset public document: cover block, chapters at
 * a reading measure, the key figures, and the sign-off with its hash and the
 * verify link (also as the QR code printed on the PDF).
 */
export default function PublicDocument({ r }: { r: Report }) {
  const { t } = useTranslation()
  const f = useFmt()
  const verifyPath = `/verify/${r.verificationToken}`
  return (
    <article lang={r.locale === 'zh' ? 'zh-CN' : 'en'} className="surface-paper overflow-hidden rounded-[var(--radius-2xl)]">
      <header className="border-b border-[var(--border-subtle)] px-6 pb-10 pt-12 sm:px-14 sm:pt-16">
        <div className="text-small text-[var(--text-tertiary)]">{r.organisation}</div>
        <h1 className="type-display mt-2 max-w-[24ch] text-[var(--text-primary)] text-balance">{r.title ?? r.organisation}</h1>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-[var(--text-secondary)]">
          <span>{t('reports.public.meta', { date: f.date(r.publishedAt), label: r.signoff?.versionLabel ?? '' })}</span>
          <a href={verifyPath} className="inline-flex items-center gap-1 text-[var(--text-link)] underline-offset-4 hover:underline">
            <ShieldCheck className="h-4 w-4" aria-hidden />{t('reports.public.verify')}
          </a>
        </div>
      </header>

      <div className="px-6 py-12 sm:px-14">
        <div className="mx-auto max-w-[68ch] space-y-14">
          {!r.snapshotAvailable && <p className="text-small text-[var(--text-secondary)]">{t('reports.public.noSnapshot')}</p>}
          {r.sections ? groupByChapter(r.sections).map(c => {
            const solo = chapterRepeatsTitle(c.chapter, c.sections.map(s => s.title))
            return (
              <section key={c.chapter} className="space-y-8">
                <h2 className="type-h1 border-b border-[var(--border-subtle)] pb-3 text-[var(--text-primary)] text-balance">{c.chapter}</h2>
                {c.sections.map(s => (
                  <section key={s.number}>
                    {!solo && <h3 className="type-h2 mb-4 text-[var(--text-primary)]"><span className="mr-2 tabular-nums text-[var(--text-tertiary)]">{s.number}</span>{s.title}</h3>}
                    {s.paragraphs.map((p, i) => p.type === 'h'
                      ? <h4 key={i} className="type-h3 mb-2 mt-6 text-[var(--text-primary)]">{p.text}</h4>
                      : <p key={i} className="mb-5 text-lead text-[var(--text-primary)]">{p.text}</p>)}
                  </section>
                ))}
              </section>
            )
          }) : r.narratives.map(n => (
            <section key={n.gri_code + n.line_item}>
              <h2 className="type-h2 text-[var(--text-primary)]"><span className="mr-2 font-mono text-small text-[var(--text-tertiary)]">{n.gri_code}</span>{chem(n.line_item)}</h2>
              <p className="mt-3 whitespace-pre-line text-lead text-[var(--text-primary)]">{n.body}</p>
            </section>
          ))}
        </div>

        {r.metrics.length > 0 && (
          <section className="mx-auto mt-16 max-w-[880px]" aria-labelledby="kpi-h">
            <h2 id="kpi-h" className="type-h2 mb-4 text-[var(--text-primary)]">{t('reports.public.kpi')}</h2>
            <TableFrame>
              <Table>
                <thead><tr><Th>{t('reports.public.colItem')}</Th><Th numeric>{t('reports.public.colValue')}</Th><Th>{t('reports.public.colUnit')}</Th></tr></thead>
                <tbody>
                  {r.metrics.map((m, i) => (
                    <tr key={i}>
                      <Td><span className="mr-2 font-mono text-caption text-[var(--text-tertiary)]">{m.gri_code}</span>{chem(m.line_item)}</Td>
                      <Td numeric>{m.display ?? f.number(m.value)}</Td>
                      <Td muted>{m.unit ?? ''}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableFrame>
          </section>
        )}
      </div>

      {r.signoff && (
        <section aria-labelledby="so-h" className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-6 py-10 sm:px-14">
          <div className="mx-auto grid max-w-[880px] gap-8 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0 space-y-4">
              <div className="flex items-center gap-3">
                <SealCheck size={28} label={t('reports.public.signoff')} />
                <h2 id="so-h" className="type-h2 text-[var(--text-primary)]">{t('reports.public.signoff')}</h2>
                <span className="font-mono text-small text-[var(--text-tertiary)]">{r.signoff.versionLabel}</span>
              </div>
              <HashValue value={r.signoff.contentHash} caption={t('reports.verify.contentHash')} />
              <ul className="space-y-1 text-small text-[var(--text-secondary)]">
                {r.signoff.signatures.map(s => <li key={s.name + s.signedAt}>{t('reports.verify.signature', { name: s.name, date: f.dateTime(s.signedAt) })}</li>)}
                {r.signoff.board && <li>{t('reports.public.board', { value: t('reports.verify.boardValue', { no: r.signoff.board.resolutionNo, date: f.date(r.signoff.board.meetingDate) }) })}</li>}
              </ul>
            </div>
            <a href={verifyPath} className="flex flex-col items-center gap-2 self-start text-caption text-[var(--text-tertiary)] hover:text-[var(--text-primary)]">
              {/* QR codes need dark modules on white in both colour modes to scan. */}
              <span className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-white p-3"><QRCodeSVG value={`${window.location.origin}${verifyPath}`} size={104} level="M" /></span>
              <span>{t('reports.public.scan')}</span>
            </a>
          </div>
        </section>
      )}
    </article>
  )
}
