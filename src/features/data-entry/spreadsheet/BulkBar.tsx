import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Download, Send, ShieldCheck, X } from 'lucide-react'
import { Button } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'

interface Props {
  selected: number
  submittable: number
  approvable: number
  busy: boolean
  onSubmit: () => void
  onApprove: () => void
  onExport: () => void
  onClear: () => void
}

/**
 * Selection actions, revealed under the toolbar while rows are selected.
 * Buttons say how many rows they will actually move; approve appears only
 * when the caller may approve some of the selection.
 */
export default function BulkBar({
  selected,
  submittable,
  approvable,
  busy,
  onSubmit,
  onApprove,
  onExport,
  onClear,
}: Props) {
  const { t } = useTranslation()
  return (
    <AnimatePresence initial={false}>
      {selected > 0 && (
        <motion.div {...collapseMotion} className="overflow-hidden">
          <div
            role="toolbar"
            aria-label={t('dataEntry.sheet.bulkToolbar')}
            className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--color-brand-soft)] px-3 py-2"
          >
            <span className="mr-1 whitespace-nowrap text-small font-medium tabular-nums text-[var(--text-primary)]">
              {t('dataEntry.sheet.nSelected', { count: selected })}
            </span>
            <Button
              size="sm"
              icon={<Send className="h-3.5 w-3.5" aria-hidden />}
              onClick={onSubmit}
              disabled={busy || submittable === 0}
              loading={busy}
            >
              {t('dataEntry.sheet.submitN', { count: submittable })}
            </Button>
            {approvable > 0 && (
              <Button
                size="sm"
                variant="secondary"
                icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
                onClick={onApprove}
                disabled={busy}
              >
                {t('dataEntry.sheet.approveN', { count: approvable })}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              icon={<Download className="h-3.5 w-3.5" aria-hidden />}
              onClick={onExport}
            >
              {t('dataEntry.sheet.exportCsv')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<X className="h-3.5 w-3.5" aria-hidden />}
              onClick={onClear}
              className="ml-auto"
            >
              {t('dataEntry.sheet.clear')}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
