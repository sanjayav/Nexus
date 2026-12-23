import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Copy } from 'lucide-react'
import { Button, Input, Select, SideSheet, notify } from '../../../ui'
import { platform, type ProvisionInput } from '../api'
import { errorCode } from '../../../lib/http/client'
import { getFramework } from '../../../lib/frameworks'
import { frameworkName } from '../../../lib/frameworks'
import { useFmt } from '../../../lib/fmt'
import { validateUscc } from '../../../../shared/org/identifiers'
import { ChoiceGroup } from '../../../components/StepFrame'
import { regionLabel } from '../labels'

const CN_DEFAULT = ['cn-sse', 'hkex-esg', 'cn-csds']
const GLOBAL_DEFAULT = ['gri', 'issb-s2', 'csrd-e1']
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Provision a tenant: organisation → region and plan (region is permanent)
 * → first administrator. One server transaction creates the org, its roles,
 * the group entity and the first-admin invitation; the success state shows
 * the tenant ID and the invitation link to send.
 */
export default function ProvisionSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const [meta, setMeta] = useState<{ regions: string[]; frameworks: string[] } | null>(null)
  const [metaError, setMetaError] = useState(false)
  const blank = {
    name: '',
    nameZh: '',
    legalNameZh: '',
    uscc: '',
    market: 'cn' as 'cn' | 'global',
    region: '',
    plan: 'standard' as ProvisionInput['plan'],
    seats: '',
    frameworks: CN_DEFAULT,
    adminName: '',
    adminEmail: '',
    adminLocale: 'zh' as 'zh' | 'en',
  }
  const [v, setV] = useState(blank)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({})
  const [done, setDone] = useState<{
    id: string
    email: string
    url: string
    expiresAt: string
    delivered: boolean
  } | null>(null)

  useEffect(() => {
    if (!open) return
    setV(blank)
    setTouched(false)
    setError(null)
    setFieldErr({})
    setDone(null)
    setMetaError(false)
    platform
      .meta()
      .then((m) => {
        setMeta(m)
        setV((x) => ({ ...x, region: m.regions[0] ?? '' }))
      })
      .catch(() => setMetaError(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((x) => ({ ...x, [k]: val }))
    setFieldErr((e) => ({ ...e, [k]: '' }))
  }
  const setMarket = (m: 'cn' | 'global') =>
    setV((x) => ({
      ...x,
      market: m,
      adminLocale: m === 'cn' ? 'zh' : 'en',
      frameworks: (m === 'cn' ? CN_DEFAULT : GLOBAL_DEFAULT).filter((id) => meta?.frameworks.includes(id) ?? true),
    }))
  const toggleFw = (id: string) =>
    setV((x) => ({
      ...x,
      frameworks: x.frameworks.includes(id) ? x.frameworks.filter((y) => y !== id) : [...x.frameworks, id],
    }))

  const seats = v.seats.trim() ? Number(v.seats) : null
  const errs: Record<string, string | null> = {
    name: !v.name.trim() ? t('console.provision.required') : null,
    uscc: v.uscc.trim()
      ? (() => {
          const r = validateUscc(v.uscc)
          return r.ok ? null : t(`setup.profile.usccErrors.${r.error}`)
        })()
      : null,
    region: !v.region ? t('console.provision.required') : null,
    seats: seats !== null && (!Number.isInteger(seats) || seats < 1) ? t('console.provision.seatsInvalid') : null,
    frameworks: v.frameworks.length === 0 ? t('console.provision.needFramework') : null,
    adminName: !v.adminName.trim() ? t('console.provision.required') : null,
    adminEmail: !EMAIL.test(v.adminEmail.trim()) ? t('invite.errors.invalidEmail') : null,
  }
  const show = (k: string) => fieldErr[k] || (touched ? errs[k] : null) || undefined
  const invalid = Object.values(errs).some(Boolean)

  async function submit() {
    setTouched(true)
    setError(null)
    if (invalid) return
    setBusy(true)
    try {
      const r = await platform.provision({
        name: v.name.trim(),
        nameZh: v.nameZh.trim() || null,
        legalNameZh: v.legalNameZh.trim() || null,
        uscc: v.uscc.trim() || null,
        market: v.market,
        region: v.region,
        plan: v.plan,
        seatLimit: seats,
        frameworks: v.frameworks,
        admin: { name: v.adminName.trim(), email: v.adminEmail.trim().toLowerCase(), locale: v.adminLocale },
      })
      setDone({
        id: r.tenant.id,
        email: r.invitation.email,
        url: r.invitation.inviteUrl,
        expiresAt: r.invitation.expiresAt,
        delivered: r.invitation.delivered,
      })
      onCreated()
    } catch (e) {
      const code = errorCode(e)
      if (code === 'email_taken') setFieldErr({ adminEmail: t('console.provision.emailTaken') })
      else if (code === 'uscc_taken') setFieldErr({ uscc: t('setup.profile.usccErrors.taken') })
      else if (code === 'region_unavailable') setFieldErr({ region: t('console.provision.regionUnavailable') })
      else setError(t('console.provision.failed'))
    } finally {
      setBusy(false)
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify.success(t('invite.copied'))
    } catch {
      notify.error(t('invite.copyFailed'))
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={busy}
      width={560}
      title={done ? t('console.provision.doneTitle') : t('console.provision.title')}
      description={done ? undefined : t('console.provision.intro')}
      footer={
        done ? (
          <Button onClick={onClose}>{t('console.provision.close')}</Button>
        ) : (
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-caption text-[var(--status-danger)]" role={error ? 'alert' : undefined}>
              {error ?? (touched && invalid ? t('console.provision.fixErrors') : '')}
            </span>
            <Button onClick={() => void submit()} loading={busy} data-testid="provision-submit">
              {t('console.provision.submit')}
            </Button>
          </div>
        )
      }
    >
      {done ? (
        <div className="space-y-4" data-testid="provision-done">
          <p className="flex items-start gap-2 text-small text-[var(--text-secondary)]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--status-success)]" aria-hidden />
            {done.delivered
              ? t('console.provision.delivered', { email: done.email })
              : t('console.provision.sendLink', { email: done.email, date: f.date(done.expiresAt) })}
          </p>
          <div>
            <p className="mb-1 text-caption text-[var(--text-tertiary)]">{t('console.provision.inviteLink')}</p>
            <div className="flex gap-2">
              <input
                readOnly
                value={done.url}
                aria-label={t('console.provision.inviteLink')}
                className="h-8 min-w-0 flex-1 rounded-control border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2 font-mono text-caption"
                onFocus={(e) => e.currentTarget.select()}
                data-testid="provision-invite-url"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void copy(done.url)}
                icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
              >
                {t('invite.copyLink')}
              </Button>
            </div>
          </div>
          <div>
            <p className="mb-1 text-caption text-[var(--text-tertiary)]">{t('console.provision.tenantId')}</p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-[var(--bg-secondary)] px-2 py-1.5 text-caption">
                {done.id}
              </code>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copy(done.id)}
                icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
              >
                {t('invite.copy')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {metaError && (
            <p role="alert" className="text-small text-[var(--status-danger)]">
              {t('console.provision.metaFailed')}
            </p>
          )}
          <p className="text-caption text-[var(--text-tertiary)] sm:hidden">{t('console.provision.mobileHint')}</p>
          <section className="space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">{t('console.provision.sections.org')}</h3>
            <ChoiceGroup
              legend={t('console.provision.market')}
              name="market"
              value={v.market}
              onChange={setMarket}
              columns={2}
              options={[
                { value: 'cn', label: t('console.market.cn'), hint: t('console.provision.marketCnHint') },
                { value: 'global', label: t('console.market.global'), hint: t('console.provision.marketGlobalHint') },
              ]}
            />
            <Input
              label={t('console.provision.name')}
              value={v.name}
              onChange={(e) => set('name', e.target.value)}
              error={show('name')}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label={t('console.provision.nameZh')}
                value={v.nameZh}
                onChange={(e) => set('nameZh', e.target.value)}
                lang="zh-CN"
              />
              <Input
                label={t('console.provision.legalNameZh')}
                value={v.legalNameZh}
                onChange={(e) => set('legalNameZh', e.target.value)}
                lang="zh-CN"
              />
            </div>
            <Input
              label={t('console.provision.uscc')}
              value={v.uscc}
              onChange={(e) => set('uscc', e.target.value.toUpperCase())}
              error={show('uscc')}
              hint={t('console.provision.usccHint')}
              spellCheck={false}
              maxLength={22}
            />
          </section>
          <section className="space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">{t('console.provision.sections.hosting')}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                label={t('console.provision.region')}
                value={v.region}
                onChange={(e) => set('region', e.target.value)}
                error={show('region')}
                options={(meta?.regions ?? []).map((r) => ({ value: r, label: regionLabel(r, i18n.language) }))}
                placeholder={meta ? undefined : '…'}
              />
              <Select
                label={t('console.provision.plan')}
                value={v.plan}
                onChange={(e) => set('plan', e.target.value as ProvisionInput['plan'])}
                options={(['trial', 'standard', 'enterprise'] as const).map((p) => ({
                  value: p,
                  label: t(`console.plans.${p}`),
                }))}
              />
              <Input
                label={t('console.provision.seats')}
                value={v.seats}
                onChange={(e) => set('seats', e.target.value)}
                inputMode="numeric"
                error={show('seats')}
                hint={t('console.provision.seatsHint')}
              />
            </div>
            <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2 text-caption text-[var(--text-secondary)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
              {t('console.provision.regionWarning')}
            </p>
            <fieldset>
              <legend className="mb-1.5 text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]">
                {t('console.provision.frameworks')}
              </legend>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {(meta?.frameworks ?? []).map((id) => {
                  const fw = getFramework(id)
                  return (
                    <label key={id} className="flex items-center gap-2 text-small text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        className="accent-[var(--color-brand)]"
                        checked={v.frameworks.includes(id)}
                        onChange={() => toggleFw(id)}
                      />
                      <span className="truncate">{fw ? frameworkName(fw, i18n.language) : id}</span>
                    </label>
                  )
                })}
              </div>
              {show('frameworks') && (
                <p className="mt-1 text-caption text-[var(--status-danger)]">{show('frameworks')}</p>
              )}
            </fieldset>
          </section>
          <section className="space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">{t('console.provision.sections.admin')}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label={t('console.provision.adminName')}
                value={v.adminName}
                onChange={(e) => set('adminName', e.target.value)}
                error={show('adminName')}
              />
              <Input
                label={t('console.provision.adminEmail')}
                type="email"
                value={v.adminEmail}
                onChange={(e) => set('adminEmail', e.target.value)}
                error={show('adminEmail')}
              />
            </div>
            <Select
              label={t('console.provision.adminLocale')}
              value={v.adminLocale}
              onChange={(e) => set('adminLocale', e.target.value as 'zh' | 'en')}
              options={[
                { value: 'zh', label: '简体中文' },
                { value: 'en', label: 'English' },
              ]}
            />
          </section>
        </div>
      )}
    </SideSheet>
  )
}
