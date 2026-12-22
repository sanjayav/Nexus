import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { FileText, X } from 'lucide-react'
import { crossfadeVariants } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import { STATEMENT_MAX_BYTES } from '../api'
import { FileDropZone, IconButton, IconTile } from '../../../ui'

/**
 * Drop zone for the signed statement: PDF only, up to 10 MB. Reports the
 * chosen file (or null) and shows why a file was refused.
 */
export default function StatementDropzone({
  file,
  onChange,
  disabled,
}: {
  file: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const [error, setError] = useState<string | null>(null)

  const accept = (fl: File | null) => {
    setError(null)
    if (!fl) {
      onChange(null)
    } else if (fl.type && fl.type !== 'application/pdf') {
      setError(t('auditor.upload.mustBePdf'))
    } else if (fl.size === 0) {
      setError(t('auditor.upload.emptyFile'))
    } else if (fl.size > STATEMENT_MAX_BYTES) {
      setError(t('auditor.upload.tooLarge'))
    } else {
      onChange(fl)
    }
  }

  return (
    <div>
      <div className="mb-1.5 text-small font-medium text-[var(--text-primary)]">{t('auditor.upload.statement')}</div>
      <AnimatePresence mode="wait" initial={false}>
        {file ? (
          <motion.div
            key="file"
            variants={crossfadeVariants}
            initial="initial"
            animate="enter"
            exit="exit"
            className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-primary)] p-4"
          >
            <IconTile icon={FileText} size="lg" tone="brand" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-small font-medium text-[var(--text-primary)]">{file.name}</div>
              <div className="text-caption tabular-nums text-[var(--text-tertiary)]">
                {t('auditor.upload.size', { size: f.number(file.size / (1024 * 1024), { maxFraction: 1 }) })}
              </div>
            </div>
            <IconButton
              size="lg"
              label={t('auditor.upload.removeFile')}
              icon={<X aria-hidden />}
              onClick={() => accept(null)}
              disabled={disabled}
            />
          </motion.div>
        ) : (
          <motion.div key="empty" variants={crossfadeVariants} initial="initial" animate="enter" exit="exit">
            <FileDropZone
              accept="application/pdf"
              disabled={disabled}
              invalid={error !== null}
              onFiles={(files) => accept(files[0] ?? null)}
              title={t('auditor.upload.drop')}
              hint={t('auditor.upload.dropHint')}
            />
          </motion.div>
        )}
      </AnimatePresence>
      {error && (
        <p role="alert" className="mt-1.5 text-caption text-[var(--status-danger)]">
          {error}
        </p>
      )}
    </div>
  )
}
