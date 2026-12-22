import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import { Button, Input } from '../../../ui'

/** The share link carries a password: ask for it, say plainly when it is wrong. */
export default function PasswordGate({ invalid, busy, onSubmit }: { invalid: boolean; busy: boolean; onSubmit: (password: string) => void }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  return (
    <form
      onSubmit={e => { e.preventDefault(); if (password) onSubmit(password) }}
      className="surface-paper mx-auto max-w-md space-y-5 rounded-[var(--radius-xl)] p-6 sm:p-8"
    >
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)]"><Lock className="h-5 w-5" aria-hidden /></span>
      <div>
        <h1 className="type-h2 text-[var(--text-primary)]">{t('reports.public.passwordTitle')}</h1>
        <p className="mt-1 text-small text-[var(--text-secondary)]">{t('reports.public.passwordBody')}</p>
      </div>
      <Input type="password" label={t('reports.public.password')} value={password} onChange={e => setPassword(e.target.value)} autoFocus
        error={invalid ? t('reports.public.passwordInvalid') : undefined} autoComplete="off" />
      <Button type="submit" fullWidth loading={busy} disabled={!password}>{t('reports.public.open')}</Button>
    </form>
  )
}
