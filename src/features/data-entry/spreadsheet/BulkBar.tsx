import { useTranslation } from 'react-i18next'
import { Download, Send, ShieldCheck } from 'lucide-react'
import { BulkAction, BulkActionBar } from '../../../ui'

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
 * Selection actions in the floating bar shown while rows are selected.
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
    <BulkActionBar
      count={selected}
      countLabel={t('dataEntry.sheet.nSelected', { count: selected })}
      clearLabel={t('dataEntry.sheet.clear')}
      aria-label={t('dataEntry.sheet.bulkToolbar')}
      onClear={onClear}
    >
      <BulkAction tone="accent" icon={<Send />} onClick={onSubmit} disabled={busy || submittable === 0} busy={busy}>
        {t('dataEntry.sheet.submitN', { count: submittable })}
      </BulkAction>
      {approvable > 0 && (
        <BulkAction icon={<ShieldCheck />} onClick={onApprove} disabled={busy}>
          {t('dataEntry.sheet.approveN', { count: approvable })}
        </BulkAction>
      )}
      <BulkAction icon={<Download />} onClick={onExport}>
        {t('dataEntry.sheet.exportCsv')}
      </BulkAction>
    </BulkActionBar>
  )
}
