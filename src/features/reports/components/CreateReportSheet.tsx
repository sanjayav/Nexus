import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthContext'
import Button from '../../../ui/Button'
import SideSheet from '../../../ui/SideSheet'
import { reportsApi, type Person, type ReportList } from '../api'
import { errorMessage, yearLabel } from '../present'

/**
 * 创建报告: pick the reporting period, the report owner (主编), the board
 * signatories and the chapters. Mandatory chapters of the outline cannot be
 * left out. The server re-checks every choice.
 */
export default function CreateReportSheet({ open, onClose, periods, outline, onCreated }: {
  open: boolean
  onClose: () => void
  periods: ReportList['periods']
  outline: ReportList['outline']
  onCreated: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const zh = i18n.language.startsWith('zh')
  const [people, setPeople] = useState<Person[]>([])
  const [periodId, setPeriodId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [signatories, setSignatories] = useState<string[]>([])
  const [annualDate, setAnnualDate] = useState('')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setPeriodId(p => p || periods[0]?.id || '')
    reportsApi.people().then(ps => {
      setPeople(ps)
      setOwnerId(o => o || (ps.find(p => p.id === user?.id && p.canOwn)?.id ?? ps.find(p => p.canOwn)?.id ?? ''))
    }).catch(e => setError(errorMessage(e, t)))
  }, [open, periods, user?.id, t])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const out = await reportsApi.create({
        period_id: periodId,
        owner_id: ownerId || undefined,
        signatory_ids: signatories,
        section_keys: outline.filter(s => !skipped.has(s.key)).map(s => s.key),
        annual_report_date: annualDate || null,
      })
      onCreated(out.id)
    } catch (e) {
      setError(errorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)] outline-none focus:border-[var(--border-focus)]'
  const signers = people.filter(p => p.canSign && p.id !== ownerId)

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={busy}
      width={560}
      title={t('reports.create.title')}
      description={t('reports.create.description')}
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>{t('reports.common.cancel')}</Button>
          <Button variant="brand" onClick={() => void submit()} loading={busy} disabled={!periodId || !ownerId}>{t('reports.create.submit')}</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <label className="block">
          <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.create.period')}</span>
          <select className={field} value={periodId} onChange={e => setPeriodId(e.target.value)} name="period">
            {periods.map(p => <option key={p.id} value={p.id}>{`${yearLabel(p.year, i18n.language)} · ${t(`reports.frameworks.${p.framework_id}`, { defaultValue: p.framework_id.toUpperCase() })}`}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.create.owner')}</span>
          <select className={field} value={ownerId} onChange={e => setOwnerId(e.target.value)} name="owner">
            {people.filter(p => p.canOwn).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="text-small font-semibold text-[var(--text-secondary)] mb-1.5">{t('reports.create.signatories')}</legend>
          <p className="text-caption text-[var(--text-tertiary)] mb-2">{t('reports.create.signatoriesHint')}</p>
          {signers.length === 0 ? (
            <p className="text-caption text-[var(--status-warning)]">{t('reports.create.noSigners')}</p>
          ) : (
            <ul className="space-y-1.5">
              {signers.map(p => (
                <li key={p.id}>
                  <label className="flex items-center gap-2 type-small text-[var(--text-primary)]">
                    <input type="checkbox" checked={signatories.includes(p.id)}
                      onChange={e => setSignatories(s => e.target.checked ? [...s, p.id] : s.filter(x => x !== p.id))} />
                    {p.name}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <label className="block">
          <span className="text-small font-semibold text-[var(--text-secondary)] mb-1.5 block">{t('reports.create.annualReportDate')}</span>
          <input type="date" className={field} value={annualDate} onChange={e => setAnnualDate(e.target.value)} />
          <span className="text-caption text-[var(--text-tertiary)] mt-1 block">{t('reports.create.annualReportHint')}</span>
        </label>
        <fieldset>
          <legend className="text-small font-semibold text-[var(--text-secondary)] mb-1.5">{t('reports.create.chapters')}</legend>
          <p className="text-caption text-[var(--text-tertiary)] mb-2">{t('reports.create.chaptersHint')}</p>
          <ul className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {outline.map(s => (
              <li key={s.key}>
                <label className="flex items-center gap-2 type-small text-[var(--text-primary)]">
                  <input type="checkbox" checked={s.mandatory || !skipped.has(s.key)} disabled={s.mandatory}
                    onChange={e => setSkipped(prev => { const n = new Set(prev); if (e.target.checked) n.delete(s.key); else n.add(s.key); return n })} />
                  <span className="tabular-nums text-[var(--text-tertiary)] w-8">{s.number}</span>
                  <span>{zh ? s.title.zh : s.title.en}</span>
                  {s.mandatory && <span className="text-caption text-[var(--text-tertiary)]">{t('reports.create.mandatory')}</span>}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        {error && <p role="alert" className="text-small text-[var(--status-danger)]">{error}</p>}
      </div>
    </SideSheet>
  )
}
