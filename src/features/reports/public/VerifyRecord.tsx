import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import type { VerifyResult } from '../api'
import { HashValue } from '../../../ui'

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-3.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-small text-[var(--text-tertiary)]">{label}</dt>
      <dd className="min-w-0 text-small text-[var(--text-primary)]">{children}</dd>
    </div>
  )
}

/** The published record the checks ran against: hashes in full, the freeze, signatures, board, timestamp. */
export default function VerifyRecord({ data }: { data: VerifyResult }) {
  const { t } = useTranslation()
  const f = useFmt()
  const r = data.report
  return (
    <section aria-labelledby="record-h">
      <h2 id="record-h" className="type-h2 mb-3 text-[var(--text-primary)]">{t('reports.verify.recordTitle')}</h2>
      <dl className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
        <Item label={t('reports.verify.pdfHash')}><HashValue value={data.pdf.sha256} name={t('reports.verify.pdfHash')} tone="plain" /></Item>
        {r && (
          <>
            <Item label={t('reports.verify.contentHash')}><HashValue value={r.contentHash} name={t('reports.verify.contentHash')} tone="plain" /></Item>
            <Item label={t('reports.verify.frozen')}>{t('reports.verify.frozenValue', { label: r.candidateLabel, date: f.dateTime(r.frozenAt) })}</Item>
            <Item label={t('reports.verify.signatures')}>
              {r.signatures.length === 0 ? '—' : (
                <ul className="space-y-1">
                  {r.signatures.map(s => <li key={`${s.name ?? ''}${s.signedAt}`}>{t('reports.verify.signature', { name: s.name ?? '—', date: f.dateTime(s.signedAt) })}</li>)}
                </ul>
              )}
            </Item>
            <Item label={t('reports.verify.board')}>{r.board ? t('reports.verify.boardValue', { no: r.board.resolutionNo ?? '—', date: f.date(r.board.meetingDate) }) : '—'}</Item>
          </>
        )}
        <Item label={t('reports.verify.anchor')}>
          {data.anchor ? t('reports.verify.anchorValue', { date: data.anchor.anchoredAt ? f.dateTime(data.anchor.anchoredAt) : '—' }) : t('reports.verify.anchorNone')}
        </Item>
      </dl>
    </section>
  )
}
