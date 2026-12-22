import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { ShieldCheck } from 'lucide-react'
import { Banner, Button, Field, Input, SegmentedControl, Textarea } from '../../ui'
import { riseIn } from '../../ui/motion'
import PublicFrame from '../../components/public/PublicFrame'
import { usePublicLanguage } from '../../lib/reportLang'
import { errorCode, errorMessage } from '../../lib/http/client'
import { useSubmitStatement } from './queries'
import StatementDropzone from './components/StatementDropzone'
import UploadOutcome from './components/UploadOutcome'

type Opinion = 'limited' | 'reasonable'

/** Server codes meaning this link can't be used any more. */
const INACTIVE_CODES = new Set([
  'assurance_token_invalid',
  'assurance_already_signed',
  'assurance_withdrawn',
  'assurance_not_pending',
])

/**
 * /assure/:token — public, no login. The auditor signs off the engagement and
 * attaches the statement PDF. The upload token is one-shot: once submitted the
 * server clears it and this link stops working.
 */
export default function AuditorUpload() {
  const { token = '' } = useParams<{ token: string }>()
  const { t } = useTranslation()
  const { lang, setLang } = usePublicLanguage(null)
  const submit = useSubmitStatement()
  const [firm, setFirm] = useState('')
  const [signedBy, setSignedBy] = useState('')
  const [opinion, setOpinion] = useState<Opinion>('limited')
  const [isae, setIsae] = useState('ISAE 3000 (Revised)')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [signerError, setSignerError] = useState<string | null>(null)
  const signerRef = useRef<HTMLInputElement>(null)

  const onSubmit = () => {
    if (!signedBy.trim()) {
      setSignerError(t('auditor.upload.needSigner'))
      signerRef.current?.focus()
      return
    }
    submit.mutate({
      upload_token: token,
      signed_by: signedBy.trim(),
      opinion_type: opinion,
      auditor_firm: firm.trim() || undefined,
      isae_reference: isae.trim() || undefined,
      notes: notes.trim() || undefined,
      file,
    })
  }

  const code = submit.error ? errorCode(submit.error) : null
  const inactive = code !== null && INACTIVE_CODES.has(code)
  const chip = (
    <>
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {t('auditor.upload.chip')}
    </>
  )

  return (
    <PublicFrame chip={chip} lang={lang} onLangChange={setLang} width="sm">
      {submit.isSuccess ? (
        <UploadOutcome kind="received" />
      ) : inactive ? (
        <UploadOutcome kind="inactive" />
      ) : (
        <motion.form
          {...riseIn(0)}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
          className="surface-paper p-6 sm:p-10"
          aria-busy={submit.isPending || undefined}
        >
          <div className="kicker text-[var(--color-brand)]">{t('auditor.upload.kicker')}</div>
          <h1 className="type-h1 mt-1 text-[var(--text-primary)]">{t('auditor.upload.title')}</h1>
          <p className="mt-2 max-w-[62ch] text-body text-[var(--text-secondary)]">{t('auditor.upload.intro')}</p>

          <div className="my-7 h-px bg-[var(--border-subtle)]" />

          <fieldset disabled={submit.isPending} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label={t('auditor.upload.firm')}
                value={firm}
                onChange={(e) => setFirm(e.target.value)}
                placeholder={t('auditor.upload.firmPlaceholder')}
                autoComplete="organization"
              />
              <Field label={t('auditor.upload.signer')} required error={signerError ?? undefined}>
                <Input
                  ref={signerRef}
                  required
                  value={signedBy}
                  onChange={(e) => {
                    setSignedBy(e.target.value)
                    setSignerError(null)
                  }}
                  placeholder={t('auditor.upload.signerPlaceholder')}
                  autoComplete="name"
                />
              </Field>
            </div>
            <div>
              <div className="mb-1.5 text-small font-medium text-[var(--text-primary)]" id="assure-level">
                {t('auditor.upload.level')}
              </div>
              <SegmentedControl<Opinion>
                fullWidth
                aria-label={t('auditor.upload.level')}
                value={opinion}
                onChange={setOpinion}
                options={[
                  { value: 'limited', label: t('auditor.upload.limited') },
                  { value: 'reasonable', label: t('auditor.upload.reasonable') },
                ]}
              />
            </div>
            <Input
              label={t('auditor.upload.standard')}
              value={isae}
              onChange={(e) => setIsae(e.target.value)}
              placeholder="ISAE 3000 (Revised)"
            />
            <Textarea
              label={t('auditor.upload.notes')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('auditor.upload.notesPlaceholder')}
              rows={3}
            />
            <StatementDropzone file={file} onChange={setFile} disabled={submit.isPending} />
          </fieldset>

          {submit.isError && (
            <Banner tone="danger" title={t('auditor.upload.failed')} className="mt-6">
              {errorMessage(submit.error)}
            </Banner>
          )}

          <div className="mt-8 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-sm text-caption text-[var(--text-tertiary)]">{t('auditor.upload.attest')}</p>
            <Button
              type="submit"
              size="lg"
              icon={<ShieldCheck className="h-4 w-4" />}
              loading={submit.isPending}
              className="whitespace-nowrap"
            >
              {t('auditor.upload.submit')}
            </Button>
          </div>
        </motion.form>
      )}
    </PublicFrame>
  )
}
