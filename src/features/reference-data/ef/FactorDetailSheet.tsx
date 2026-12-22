import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Trash2 } from 'lucide-react'
import { Button, type DetailItem, DetailList, notify, SideSheet, StatusPill, useConfirm } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import { FactorSourceBadge, PreferredMarker, isCnRegion, regionLabel } from '../../../components/factors'
import { useDeleteFactor } from '../queries'
import { SCOPE_COLOR, activityLabel, categoryLabel, versionsOf, type FactorRow } from './model'

export default function FactorDetailSheet({
  row,
  open,
  rows,
  isCn,
  onClose,
  onSelect,
}: {
  /** Kept after closing so the sheet animates out with its content. */
  row: FactorRow | null
  open: boolean
  rows: FactorRow[]
  isCn: boolean
  onClose: () => void
  onSelect: (row: FactorRow) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const remove = useDeleteFactor()
  const [copied, setCopied] = useState(false)

  if (!row) return null

  const name = activityLabel(t, row.fuel_or_activity)
  const versions = versionsOf(row, rows)
  const status = row.deprecated ? 'deprecated' : row.preferred ? 'preferred' : 'active'
  const gas = (label: string, v: FactorRow['co2_per_unit']) =>
    v == null ? null : `${label} ${f.number(v, { maxFraction: 6 })}`
  const gases = [gas('CO₂', row.co2_per_unit), gas('CH₄', row.ch4_per_unit), gas('N₂O', row.n2o_per_unit)]
    .filter(Boolean)
    .join(' · ')

  const provenance: DetailItem[] = [
    { id: 'publisher', label: t('efLibrary.detail.publisher'), value: row.source, strong: true },
    { id: 'version', label: t('efLibrary.detail.version'), value: row.source_version ?? '—' },
    { id: 'year', label: t('efLibrary.detail.dataYear'), value: row.year || '—', strong: true },
    { id: 'region', label: t('efLibrary.row.region'), value: `${regionLabel(t, row.region)} · ${row.region}` },
    { id: 'scope', label: t('efLibrary.cols.scope'), value: t(`efLibrary.scope.${row.scope}`) },
    {
      id: 'category',
      label: t('efLibrary.modal.category'),
      value: [categoryLabel(t, row.category), row.subcategory ? categoryLabel(t, row.subcategory) : null]
        .filter(Boolean)
        .join(' · '),
    },
    {
      id: 'valid',
      label: t('efLibrary.row.validFrom'),
      value: row.valid_to
        ? `${f.date(row.valid_from)} – ${f.date(row.valid_to)}`
        : t('efLibrary.detail.validOpen', { from: f.date(row.valid_from) }),
    },
    {
      id: 'gases',
      label: t('efLibrary.row.gases'),
      value: gases || t('efLibrary.row.gasesNone'),
      strong: Boolean(gases),
    },
    ...(row.notes ? [{ id: 'notes', label: t('efLibrary.row.notes'), value: row.notes, wide: true }] : []),
    { id: 'added', label: t('efLibrary.detail.added'), value: f.date(row.created_at) },
  ]

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${row.co2e_per_unit} ${row.unit}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
      notify.success(t('efLibrary.toast.copied', { value: f.exact(row.co2e_per_unit, row.unit) }))
    } catch {
      notify.error(t('efLibrary.toast.copyFailed'))
    }
  }

  const del = async () => {
    const ok = await confirm({
      title: t('efLibrary.deleteTitle', { name }),
      description: t('efLibrary.confirmDelete'),
      confirmLabel: t('efLibrary.row.deleteShort'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await remove.mutateAsync(row.id)
      notify.success(t('efLibrary.toast.removed'))
      onClose()
    } catch (e) {
      notify.error(t('efLibrary.toast.deleteFailed'), { description: errorMessage(e) })
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      width={520}
      busy={remove.isPending}
      title={name}
      description={categoryLabel(t, row.category)}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void del()}
            loading={remove.isPending}
            icon={<Trash2 className="h-4 w-4" />}
            className="!text-[var(--status-danger)]"
          >
            {t('efLibrary.row.deleteShort')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void copy()}
            icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          >
            {t('efLibrary.row.copy')}
          </Button>
        </div>
      }
    >
      <div className="space-y-7">
        <div>
          <div className="flex items-center gap-2 text-caption text-[var(--text-tertiary)]">
            <span className="h-2 w-2 rounded-full" style={{ background: SCOPE_COLOR[row.scope] }} aria-hidden />
            {t('efLibrary.detail.factorValue')}
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="type-h1 type-figure text-[var(--text-primary)]">
              {f.number(row.co2e_per_unit, { maxFraction: 6 })}
            </span>
            <span className="text-small text-[var(--text-secondary)]">{f.unit(row.unit)}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <FactorSourceBadge source={row.source} version={row.source_version} validFrom={row.valid_from} size="md" />
            {status === 'preferred' && <PreferredMarker size="md" regional={isCn ? isCnRegion(row.region) : true} />}
            {status === 'deprecated' && <StatusPill tone="neutral">{t('efLibrary.status.deprecated')}</StatusPill>}
          </div>
        </div>

        <section aria-labelledby="ef-provenance">
          <h3 id="ef-provenance" className="type-h3 mb-3 text-[var(--text-primary)]">
            {t('efLibrary.detail.provenance')}
          </h3>
          <DetailList items={provenance} />
        </section>

        {versions.length > 1 && (
          <section aria-labelledby="ef-versions">
            <h3 id="ef-versions" className="type-h3 text-[var(--text-primary)]">
              {t('efLibrary.detail.versions', { count: versions.length })}
            </h3>
            <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">{t('efLibrary.detail.versionsHint')}</p>
            <ul className="mt-3 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
              {versions.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(v)}
                    aria-current={v.id === row.id ? 'true' : undefined}
                    className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-small transition-colors duration-micro hover:bg-[var(--bg-hover)] ${v.id === row.id ? 'bg-[var(--bg-secondary)]' : ''}`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FactorSourceBadge source={v.source} version={v.source_version} validFrom={v.valid_from} />
                      {v.preferred && !v.deprecated && (
                        <PreferredMarker regional={isCn ? isCnRegion(v.region) : true} />
                      )}
                    </span>
                    <span className="whitespace-nowrap tabular-nums font-medium text-[var(--text-primary)]">
                      {f.number(v.co2e_per_unit, { maxFraction: 6 })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SideSheet>
  )
}
