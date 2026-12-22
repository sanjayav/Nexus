import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardPaste, Copy, Plus, Send, X } from 'lucide-react'
import { Button, IconButton, notify } from '../ui'
import type { OrgEntity } from '../lib/api/org'
import { unitOptions } from '../lib/unitOptions'
import { roleDisplayName } from '../lib/roles'
import { type InvitationLink, invitations as invitationsApi } from '../lib/api/tenancy'
import type { ApiRole } from '../lib/api/users'
import { systemRole } from '../../shared/access'
import { inputClass } from '../ui/tableMotion'

/**
 * Invite people — one row per person: 姓名 · 邮箱 · 角色 · 负责范围. Paste a
 * list ("name, email, role" per line; role matched by English or Chinese
 * name). The server checks every row (role grantable, scope present for
 * entity-scoped roles, not already a member or invited) and creates them all
 * or none. When email is not configured the links are shown to copy.
 */
interface Row {
  key: number
  name: string
  email: string
  roleId: string
  entityId: string
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function InviteComposer({
  roles,
  entities,
  onSent,
  defaultRoleSlug = 'data_contributor',
}: {
  roles: ApiRole[]
  entities: OrgEntity[]
  onSent: (links: InvitationLink[]) => void
  defaultRoleSlug?: string
}) {
  const { t, i18n } = useTranslation()
  const zh = !!i18n.language?.startsWith('zh')
  const grantable = useMemo(() => roles.filter((r) => systemRole(r.slug)?.scope !== 'platform'), [roles])
  const defaultRole = grantable.find((r) => r.slug === defaultRoleSlug)?.id ?? grantable.at(0)?.id ?? ''
  const [seq, setSeq] = useState(1)
  const [rows, setRows] = useState<Row[]>([{ key: 0, name: '', email: '', roleId: defaultRole, entityId: '' }])
  const [pasteOpen, setPasteOpen] = useState(false)
  const [paste, setPaste] = useState('')
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({})
  const [touched, setTouched] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [links, setLinks] = useState<InvitationLink[] | null>(null)

  const roleById = useMemo(() => new Map(grantable.map((r) => [r.id, r])), [grantable])
  const scoped = (roleId: string) => systemRole(roleById.get(roleId)?.slug)?.dataScope === 'entity'
  const entityOptions = useMemo(() => unitOptions(entities), [entities])

  const clientErrors = (r: Row): string | null => {
    if (!r.name.trim() && !r.email.trim()) return null
    if (!r.name.trim()) return t('invite.errors.nameRequired')
    if (!EMAIL.test(r.email.trim())) return t('invite.errors.invalidEmail')
    if (!r.roleId) return t('invite.errors.roleRequired')
    if (scoped(r.roleId) && !r.entityId) return t('invite.errors.scope_required')
    return null
  }
  const filled = rows.filter((r) => r.name.trim() || r.email.trim())
  const firstError = filled.map(clientErrors).find(Boolean) ?? null
  const update = (key: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
    setRowErrors((e) => ({ ...e, [key]: '' }))
  }
  const addRow = () => {
    setRows((rs) => [...rs, { key: seq, name: '', email: '', roleId: defaultRole, entityId: '' }])
    setSeq((s) => s + 1)
  }

  function applyPaste() {
    const out: Row[] = []
    const errs: Record<number, string> = {}
    let k = seq
    for (const line of paste.split(/\r?\n/)) {
      const cells = line
        .split(/\t|,|，|、|;|；/)
        .map((c) => c.trim())
        .filter(Boolean)
      if (cells.length < 2) continue
      const [name, email, roleText] = cells
      const match = roleText
        ? grantable.find((r) =>
            [r.name, r.slug, systemRole(r.slug)?.nameZh ?? ''].some(
              (n) => n && n.toLowerCase() === roleText.toLowerCase(),
            ),
          )
        : undefined
      out.push({ key: k, name, email, roleId: match?.id ?? (roleText ? '' : defaultRole), entityId: '' })
      if (roleText && !match) errs[k] = t('invite.errors.roleUnknown', { role: roleText })
      k += 1
    }
    if (out.length === 0) return
    setSeq(k)
    setRows((rs) => [...rs.filter((r) => r.name.trim() || r.email.trim()), ...out])
    setRowErrors(errs)
    setPaste('')
    setPasteOpen(false)
  }

  async function send() {
    setTouched(true)
    setError(null)
    if (filled.length === 0 || firstError) return
    setSending(true)
    try {
      const res = await invitationsApi.create(
        filled.map((r) => ({
          name: r.name.trim(),
          email: r.email.trim().toLowerCase(),
          roleId: r.roleId,
          entityId: r.entityId || null,
          locale: zh ? 'zh' : 'en',
        })),
      )
      setLinks(res.invitations)
      setRows([{ key: seq, name: '', email: '', roleId: defaultRole, entityId: '' }])
      setSeq((s) => s + 1)
      setTouched(false)
      notify.success(t('invite.sent', { count: res.invitations.length }))
      onSent(res.invitations)
    } catch (e) {
      const body = (
        e as { body?: { code?: string; errors?: Array<{ index: number; code: string }>; seatLimit?: number } }
      ).body
      if (body?.code === 'invalid_rows' && body.errors) {
        const errs: Record<number, string> = {}
        for (const er of body.errors) {
          const row = filled.at(er.index)
          if (row) errs[row.key] = t(`invite.errors.${er.code}`, { defaultValue: t('invite.errors.generic') })
        }
        setRowErrors(errs)
        setError(t('invite.errors.fixRows'))
      } else if (body?.code === 'seat_limit') setError(t('invite.errors.seatLimit', { limit: body.seatLimit }))
      else if (body?.code === 'rank_exceeded' || body?.code === 'permission_escalation')
        setError(t('invite.errors.rank'))
      else setError(t('invite.errors.generic'))
    } finally {
      setSending(false)
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('invite.copied'))
    } catch {
      notify.error(t('invite.copyFailed'))
    }
  }

  return (
    <div className="space-y-3">
      <div className="hidden grid-cols-[1fr_1.3fr_1fr_1fr_36px] gap-2 px-1 text-caption font-medium text-[var(--text-tertiary)] md:grid">
        <span>{t('invite.cols.name')}</span>
        <span>{t('invite.cols.email')}</span>
        <span>{t('invite.cols.role')}</span>
        <span>{t('invite.cols.scope')}</span>
        <span />
      </div>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const err = rowErrors[r.key] || (touched ? clientErrors(r) : null)
          return (
            <li
              key={r.key}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2 md:border-0 md:p-0"
            >
              <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1.3fr_1fr_1fr_36px]">
                <input
                  aria-label={t('invite.rowLabel', { field: t('invite.cols.name'), n: i + 1 })}
                  className={inputClass}
                  placeholder={t('invite.cols.name')}
                  value={r.name}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                  autoComplete="off"
                />
                <input
                  aria-label={t('invite.rowLabel', { field: t('invite.cols.email'), n: i + 1 })}
                  className={inputClass}
                  placeholder="name@company.com"
                  type="email"
                  value={r.email}
                  onChange={(e) => update(r.key, { email: e.target.value })}
                  autoComplete="off"
                />
                <select
                  aria-label={t('invite.rowLabel', { field: t('invite.cols.role'), n: i + 1 })}
                  className={inputClass}
                  value={r.roleId}
                  onChange={(e) => update(r.key, { roleId: e.target.value })}
                >
                  <option value="" disabled>
                    {t('invite.chooseRole')}
                  </option>
                  {grantable.map((role) => (
                    <option key={role.id} value={role.id}>
                      {roleDisplayName(role, zh)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('invite.rowLabel', { field: t('invite.cols.scope'), n: i + 1 })}
                  className={inputClass}
                  value={r.entityId}
                  onChange={(e) => update(r.key, { entityId: e.target.value })}
                >
                  <option value="">{scoped(r.roleId) ? t('invite.chooseUnit') : t('invite.scopeAll')}</option>
                  {entityOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <IconButton
                  size="lg"
                  tone="danger"
                  className="justify-self-end md:mt-0.5"
                  onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))}
                  label={t('invite.removeRow', { n: i + 1 })}
                  disabled={rows.length === 1}
                  icon={<X aria-hidden />}
                />
              </div>
              {err && (
                <p role="alert" className="mt-1 px-1 text-caption text-[var(--status-danger)]">
                  {err}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={addRow} icon={<Plus className="h-3.5 w-3.5" aria-hidden />}>
          {t('invite.addRow')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setPasteOpen((o) => !o)}
          aria-expanded={pasteOpen}
          icon={<ClipboardPaste className="h-3.5 w-3.5" aria-hidden />}
        >
          {t('invite.paste')}
        </Button>
        <span className="flex-1" />
        <Button
          onClick={() => void send()}
          loading={sending}
          disabled={filled.length === 0}
          icon={<Send className="h-4 w-4" aria-hidden />}
          data-testid="invite-send"
        >
          {filled.length > 1 ? t('invite.sendMany', { count: filled.length }) : t('invite.send')}
        </Button>
      </div>
      {pasteOpen && (
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
          <label htmlFor="invite-paste" className="block text-small font-medium text-[var(--text-primary)]">
            {t('invite.paste')}
          </label>
          <p className="text-caption text-[var(--text-tertiary)]">{t('invite.pasteHint')}</p>
          <textarea
            id="invite-paste"
            rows={4}
            className={`${inputClass} mt-2 h-auto py-2 font-mono`}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={t('invite.pastePlaceholder')}
          />
          <div className="mt-2 flex justify-end">
            <Button size="sm" onClick={applyPaste} disabled={!paste.trim()}>
              {t('invite.pasteApply')}
            </Button>
          </div>
        </div>
      )}
      {(error || (touched && firstError)) && (
        <p role="alert" className="text-small text-[var(--status-danger)]">
          {error ?? firstError}
        </p>
      )}

      {links && links.some((l) => !l.delivered) && (
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--status-warning-line,var(--border-subtle))] bg-[var(--bg-secondary)] p-3"
          data-testid="invite-links"
        >
          <p className="text-small font-medium text-[var(--text-primary)]">{t('invite.noEmailTitle')}</p>
          <p className="text-caption text-[var(--text-secondary)]">{t('invite.noEmail')}</p>
          <ul className="mt-2 space-y-1.5">
            {links
              .filter((l) => !l.delivered)
              .map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-small text-[var(--text-primary)]">{l.email}</span>
                  <input
                    readOnly
                    value={l.inviteUrl}
                    aria-label={t('invite.linkFor', { email: l.email })}
                    className={`${inputClass} h-8 min-w-0 flex-[2] font-mono text-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    data-invite-email={l.email}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void copy(l.inviteUrl)}
                    icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
                  >
                    {t('invite.copyLink')}
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
      <p className="text-caption text-[var(--text-tertiary)]">{t('invite.expiryNote', { days: 7 })}</p>
    </div>
  )
}
