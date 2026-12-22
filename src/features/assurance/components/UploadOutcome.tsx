import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { LinkIcon } from 'lucide-react'
import { SealCheck } from '../../../ui'
import { riseIn } from '../../../ui/motion'

/** After submitting (sealed) or when the link can no longer be used (inactive). */
export default function UploadOutcome({ kind }: { kind: 'received' | 'inactive' }) {
  const { t } = useTranslation()
  const received = kind === 'received'
  return (
    <motion.section
      {...riseIn(0)}
      role="status"
      className="surface-paper flex flex-col items-center px-6 py-12 text-center sm:p-14"
    >
      {received ? (
        <SealCheck size={72} ripple delay={0.15} label={t('auditor.upload.receivedTitle')} />
      ) : (
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--bg-secondary)] text-[var(--text-tertiary)]">
          <LinkIcon className="h-7 w-7" aria-hidden />
        </span>
      )}
      <h1 className="type-h1 mt-6 text-[var(--text-primary)]">
        {received ? t('auditor.upload.receivedTitle') : t('auditor.upload.inactiveTitle')}
      </h1>
      <p className="mt-3 max-w-md text-pretty text-body text-[var(--text-secondary)]">
        {received ? t('auditor.upload.receivedBody') : t('auditor.upload.inactiveBody')}
      </p>
      {received && <p className="mt-6 text-caption text-[var(--text-tertiary)]">{t('auditor.upload.inactive')}</p>}
    </motion.section>
  )
}
