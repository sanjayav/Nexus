import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, ShieldAlert, ShieldOff } from 'lucide-react'
import { Button, SealCheck } from '../../../ui'
import { crossfadeVariants } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import type { ChainVerifyReport } from '../api'
import { shortHash } from '../model'

type Verdict = 'checking' | 'intact' | 'broken' | 'empty' | 'failed'

function verdictOf(report: ChainVerifyReport | undefined, checking: boolean, failed: boolean): Verdict {
  if (checking && !report) return 'checking'
  if (failed && !report) return 'failed'
  if (!report) return 'checking'
  if (report.totalRecords === 0) return 'empty'
  return report.verified ? 'intact' : 'broken'
}

/**
 * The page's lead element: is the chain intact? Intact shows the seal and how
 * many records were recomputed; broken names the first bad block and offers
 * to open it.
 */
export default function ChainVerdict({
  report,
  checking,
  failed,
  checkedAt,
  onOpenBlock,
}: {
  report: ChainVerifyReport | undefined
  checking: boolean
  failed: boolean
  checkedAt: number
  onOpenBlock: (block: number) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const verdict = verdictOf(report, checking, failed)
  const broken = verdict === 'broken'

  const title = {
    checking: t('blockchain.verdict.checking'),
    intact: t('blockchain.verdict.intact'),
    broken: t('blockchain.verdict.broken', { block: report?.brokenAt ?? '—' }),
    empty: t('blockchain.verdict.empty'),
    failed: t('blockchain.verdict.failed'),
  }[verdict]
  const body = {
    checking: t('blockchain.verdict.checkingBody'),
    intact: t('blockchain.verdict.intactBody', {
      count: report?.totalRecords ?? 0,
      formattedCount: f.number(report?.totalRecords ?? 0),
    }),
    broken: t('blockchain.verdict.brokenBody'),
    empty: t('blockchain.verdict.emptyBody'),
    failed: t('blockchain.verdict.failedBody'),
  }[verdict]

  return (
    <section
      aria-live="polite"
      aria-busy={checking || undefined}
      data-verdict={verdict}
      className={`surface-paper mb-8 overflow-hidden ${broken ? '!border-[var(--status-danger-line)]' : ''}`}
    >
      <div className="flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-5">
          <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={verdict}
                variants={crossfadeVariants}
                initial="initial"
                animate="enter"
                exit="exit"
                className="inline-flex"
              >
                <VerdictIcon verdict={verdict} />
              </motion.span>
            </AnimatePresence>
          </div>
          <div className="min-w-0">
            <h2 className={`type-h1 ${broken ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}>
              {title}
            </h2>
            <p className="mt-1.5 max-w-[60ch] text-lead text-[var(--text-secondary)]">{body}</p>
            {broken && report?.brokenReason && (
              <p className="mt-2 font-mono text-caption text-[var(--text-tertiary)]">
                {t('blockchain.verdict.reason', { reason: report.brokenReason })}
              </p>
            )}
            {broken && report?.brokenAt != null && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => onOpenBlock(report.brokenAt as number)}
              >
                {t('blockchain.verdict.openBlock', { block: report.brokenAt })}
              </Button>
            )}
          </div>
        </div>
        {report?.tipHash && (
          <dl className="flex-shrink-0 space-y-1 border-t border-[var(--border-subtle)] pt-4 text-caption lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <dt className="text-[var(--text-tertiary)]">{t('blockchain.verdict.tip')}</dt>
            <dd className="font-mono text-small text-[var(--text-primary)]" title={report.tipHash}>
              {shortHash(report.tipHash, 12, 8)}
            </dd>
            {checkedAt > 0 && (
              <dd className="pt-1 text-[var(--text-tertiary)]">
                {t('blockchain.verdict.checkedAt', { time: f.relative(checkedAt) })}
              </dd>
            )}
          </dl>
        )}
      </div>
    </section>
  )
}

function VerdictIcon({ verdict }: { verdict: Verdict }) {
  switch (verdict) {
    case 'intact':
      return <SealCheck size={52} ripple />
    case 'broken':
      return (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
          <ShieldAlert className="h-6 w-6" aria-hidden />
        </span>
      )
    case 'failed':
    case 'empty':
      return (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-secondary)] text-[var(--text-tertiary)]">
          <ShieldOff className="h-6 w-6" aria-hidden />
        </span>
      )
    case 'checking':
      return (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-secondary)] text-[var(--text-tertiary)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        </span>
      )
  }
}
