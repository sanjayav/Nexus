import { useTranslation } from 'react-i18next'
import { ShieldX } from 'lucide-react'
import { SealCheck } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { VerifyResult } from '../api'
import { yearLabel } from '../present'

/**
 * One big answer: does this file match what was published? The seal draws in
 * once for a pass; a failure names itself in danger red. The verdict is the
 * page's H1.
 */
export default function VerdictHero({ data, verified }: { data: VerifyResult; verified: boolean }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const r = data.report
  return (
    <section
      aria-live="polite"
      className={`overflow-hidden rounded-[var(--radius-2xl)] border ${verified ? 'border-[var(--status-success-line)] bg-[var(--status-success-soft)]' : 'border-[var(--status-danger-line)] bg-[var(--status-danger-soft)]'}`}
    >
      <div className="flex flex-col items-center px-6 pb-8 pt-10 text-center sm:px-10 sm:pt-12">
        {verified
          ? <SealCheck size={72} ripple label={t('reports.verify.verified')} />
          : <span className="inline-flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[var(--bg-primary)]"><ShieldX className="h-9 w-9 text-[var(--status-danger)]" aria-hidden /></span>}
        <h1 className={`type-h1 mt-6 text-balance ${verified ? 'text-[var(--text-primary)]' : 'text-[var(--status-danger)]'}`} data-testid="verify-verdict">
          {verified ? t('reports.verify.verified') : t('reports.verify.failed')}
        </h1>
        <p className="mt-2 max-w-[52ch] text-small text-[var(--text-secondary)]">{verified ? t('reports.verify.verifiedBody') : t('reports.verify.failedBody')}</p>
      </div>
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] px-6 py-5 sm:px-10">
        <div className="text-caption text-[var(--text-tertiary)]">{data.organisation}</div>
        <div className="mt-0.5 type-h3 text-[var(--text-primary)]">
          {r ? r.title : t('reports.verify.legacy', { year: data.year ? yearLabel(data.year, i18n.language) : '—' })}
          {r && <span className="ml-2 font-mono text-small font-normal text-[var(--text-tertiary)]">{r.label}</span>}
        </div>
        <p className="mt-1 text-small text-[var(--text-tertiary)]">{t('reports.verify.publishedMeta', { date: f.dateTime(data.published.at), name: data.published.by ?? '—' })}</p>
      </div>
    </section>
  )
}
