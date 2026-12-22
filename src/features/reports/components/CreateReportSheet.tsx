import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import { useAuth } from '../../../lib/session'
import { Avatar, Banner, Button, Input, Select, SideSheet } from '../../../ui'
import type { ReportList } from '../api'
import { useCreateReport, useReportPeople } from '../queries'
import { errorMessage, yearLabel } from '../present'

const checkbox = 'h-4 w-4 flex-shrink-0 rounded-[var(--radius-xs)] accent-[var(--text-primary)]'

/**
 * 创建报告: pick the reporting period, the report owner (主编), the board
 * signatories and the chapters. Mandatory chapters of the outline cannot be
 * left out. The server re-checks every choice.
 */
export default function CreateReportSheet({
  open,
  onClose,
  periods,
  outline,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  periods: ReportList['periods']
  outline: ReportList['outline']
  onCreated: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const zh = i18n.language.startsWith('zh')
  const people = useReportPeople(open)
  const create = useCreateReport()
  const [periodId, setPeriodId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [signatories, setSignatories] = useState<string[]>([])
  const [annualDate, setAnnualDate] = useState('')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setError(null)
      setPeriodId((p) => p || periods[0]?.id || '')
    }
  }, [open, periods])
  useEffect(() => {
    const ps = people.data
    if (!ps) return
    setOwnerId((o) => o || (ps.find((p) => p.id === user?.id && p.canOwn)?.id ?? ps.find((p) => p.canOwn)?.id ?? ''))
  }, [people.data, user?.id])

  const submit = async () => {
    setError(null)
    try {
      const out = await create.mutateAsync({
        period_id: periodId,
        owner_id: ownerId || undefined,
        signatory_ids: signatories,
        section_keys: outline.filter((s) => !skipped.has(s.key)).map((s) => s.key),
        annual_report_date: annualDate || null,
      })
      onCreated(out.id)
    } catch (e) {
      setError(errorMessage(e, t))
    }
  }

  const list = people.data ?? []
  const signers = list.filter((p) => p.canSign && p.id !== ownerId)
  const chosen = outline.filter((s) => s.mandatory || !skipped.has(s.key)).length
  const busy = create.isPending

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={busy}
      width={560}
      title={t('reports.create.title')}
      description={t('reports.create.description')}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('reports.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={!periodId || !ownerId}>
            {t('reports.create.submit')}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {(error || people.error) && <Banner tone="danger">{error ?? errorMessage(people.error, t)}</Banner>}
        <Select
          label={t('reports.create.period')}
          name="period"
          value={periodId}
          onChange={(e) => setPeriodId(e.target.value)}
          options={periods.map((p) => ({
            value: p.id,
            label: `${yearLabel(p.year, i18n.language)} · ${t(`reports.frameworks.${p.framework_id}`, { defaultValue: p.framework_id.toUpperCase() })}`,
          }))}
        />
        <Select
          label={t('reports.create.owner')}
          name="owner"
          value={ownerId}
          onChange={(e) => setOwnerId(e.target.value)}
          disabled={!people.data}
          options={list.filter((p) => p.canOwn).map((p) => ({ value: p.id, label: p.name }))}
        />

        <fieldset>
          <legend className="text-small font-medium text-[var(--text-primary)]">
            {t('reports.create.signatories')}
          </legend>
          <p className="mb-2 mt-0.5 text-caption text-[var(--text-tertiary)]">{t('reports.create.signatoriesHint')}</p>
          {people.data && signers.length === 0 ? (
            <Banner tone="warning">{t('reports.create.noSigners')}</Banner>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
              {signers.map((p) => (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-small text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
                    <input
                      type="checkbox"
                      className={checkbox}
                      checked={signatories.includes(p.id)}
                      onChange={(e) =>
                        setSignatories((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))
                      }
                    />
                    <Avatar name={p.name} size="xs" />
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <Input
          label={t('reports.create.annualReportDate')}
          type="date"
          value={annualDate}
          onChange={(e) => setAnnualDate(e.target.value)}
          hint={t('reports.create.annualReportHint')}
        />

        <fieldset>
          <legend className="flex w-full items-baseline justify-between text-small font-medium text-[var(--text-primary)]">
            <span>{t('reports.create.chapters')}</span>
            <span className="text-caption font-normal tabular-nums text-[var(--text-tertiary)]">
              {t('reports.create.chaptersCount', { count: chosen, total: outline.length })}
            </span>
          </legend>
          <p className="mb-2 mt-0.5 text-caption text-[var(--text-tertiary)]">{t('reports.create.chaptersHint')}</p>
          <ul className="max-h-80 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
            {outline.map((s) => (
              <li key={s.key}>
                <label
                  className={`flex items-center gap-3 px-3 py-2 text-small ${s.mandatory ? 'text-[var(--text-secondary)]' : 'cursor-pointer text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}`}
                >
                  <input
                    type="checkbox"
                    className={checkbox}
                    checked={s.mandatory || !skipped.has(s.key)}
                    disabled={s.mandatory}
                    onChange={(e) =>
                      setSkipped((prev) => {
                        const n = new Set(prev)
                        if (e.target.checked) n.delete(s.key)
                        else n.add(s.key)
                        return n
                      })
                    }
                  />
                  <span className="w-8 flex-shrink-0 tabular-nums text-[var(--text-tertiary)]">{s.number}</span>
                  <span className="min-w-0 flex-1">{zh ? s.title.zh : s.title.en}</span>
                  {s.mandatory && (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap text-caption text-[var(--text-tertiary)]">
                      <Lock className="h-3 w-3" aria-hidden />
                      {t('reports.create.mandatory')}
                    </span>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
    </SideSheet>
  )
}
