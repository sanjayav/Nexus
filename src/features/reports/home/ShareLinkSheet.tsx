import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmSheet, HashValue, Input, notify } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ArtifactDto } from '../api'
import { useCreateShareLink } from '../queries'
import { readableError } from '../present'

/** Public share link for a published file. The password is never round-tripped (bcrypt on the server). */
export default function ShareLinkSheet({ artifact, onClose }: { artifact: ArtifactDto; onClose: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const create = useCreateShareLink()
  const [days, setDays] = useState('30')
  const [password, setPassword] = useState('')
  const [result, setResult] = useState<{ url: string; expires_at: string | null } | null>(null)
  const [open, setOpen] = useState(true)
  // Generating swaps the sheet to its "ready" step instead of closing it.
  const generated = useRef(false)
  const close = (o: boolean) => {
    if (o) return
    if (generated.current) {
      generated.current = false
      return
    }
    setOpen(false)
    window.setTimeout(onClose, 260)
  }

  if (!result) {
    const n = Number(days)
    return (
      <ConfirmSheet
        open={open}
        onOpenChange={close}
        title={t('publishing.share.title')}
        description={t('publishing.share.intro')}
        confirmLabel={t('publishing.share.generate')}
        cancelLabel={t('publishing.share.cancel')}
        onConfirm={async () => {
          if (password && password.length < 4) throw new Error(t('publishing.share.passwordShort'))
          try {
            const r = await create.mutateAsync({
              artifact_id: artifact.id,
              expires_in_days: n > 0 ? Math.min(n, 3650) : undefined,
              password: password || undefined,
            })
            generated.current = true
            setResult({ url: `${window.location.origin}${r.url}`, expires_at: r.expires_at })
          } catch (e) {
            throw readableError(e, t)
          }
        }}
      >
        <div className="space-y-4">
          <Input
            label={t('publishing.share.expires')}
            type="number"
            min={0}
            max={3650}
            value={days}
            onChange={(e) => setDays(e.target.value)}
            hint={t('publishing.share.expiresHint')}
          />
          <Input
            label={t('publishing.share.password')}
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('publishing.share.passwordPlaceholder')}
            autoComplete="off"
          />
        </div>
      </ConfirmSheet>
    )
  }
  return (
    <ConfirmSheet
      open={open}
      onOpenChange={close}
      title={t('publishing.share.ready')}
      description={t('publishing.share.readyBody')}
      confirmLabel={t('publishing.share.copyAndClose')}
      cancelLabel={t('publishing.share.done')}
      onConfirm={async () => {
        try {
          await navigator.clipboard.writeText(result.url)
          notify.success(t('publishing.share.copied'))
        } catch {
          notify.info(t('publishing.assuranceRow.copyManually'))
        }
      }}
    >
      <div className="space-y-2">
        <HashValue value={result.url} />
        {result.expires_at && (
          <div className="text-caption text-[var(--text-tertiary)]">
            {t('publishing.share.expiresOn', { date: f.dateTime(result.expires_at) })}
          </div>
        )}
        {password && (
          <div className="text-caption text-[var(--text-tertiary)]">{t('publishing.share.passwordActive')}</div>
        )}
      </div>
    </ConfirmSheet>
  )
}
