import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Download } from 'lucide-react'
import { Button, PageHeader, Section, SegmentedControl, StatLedger, notify } from '../../ui'
import { textSwapVariants } from '../../ui/motion'
import { downloadCsv } from '../../lib/csv'
import { GWP_DATA, GWP_SETS, gwpValue, type GwpRecord, type GwpSet } from './gwp/data'
import { useGwpLabels } from './gwp/labels'
import GwpTable, { type GwpFilters } from './gwp/GwpTable'
import GwpDetailSheet from './gwp/GwpDetailSheet'
import GwpReference from './gwp/GwpReference'

const CSV_COLUMNS = [
  'name',
  'formula',
  'casNumber',
  'category',
  'gwp100_ar6',
  'gwp100_ar5',
  'gwp20_ar6',
  'lifetime',
  'source',
] as const

/**
 * /admin/gwp — IPCC Global Warming Potential values. The value set (AR6 or
 * AR5, 100- or 20-year) is the one decision here, so it leads the page; the
 * table and each gas's sheet follow it.
 */
export default function GWPValues() {
  const { t } = useTranslation()
  const labels = useGwpLabels()
  const [set, setSet] = useState<GwpSet>('ar6_100')
  const [filters, setFilters] = useState<GwpFilters>({ search: '', category: 'all' })
  const [sheet, setSheet] = useState<{ gas: GwpRecord | null; open: boolean }>({ gas: null, open: false })

  const max = useMemo(() => Math.max(...GWP_DATA.map((g) => Math.max(g.gwp100_ar6, g.gwp20_ar6, g.gwp100_ar5))), [])
  const rows = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return GWP_DATA.filter((g) => {
      if (filters.category !== 'all' && g.category !== filters.category) return false
      if (!q) return true
      return [g.name, labels.gas(g), g.formula, g.casNumber, labels.category(g.category)].some((s) =>
        s.toLowerCase().includes(q),
      )
    })
  }, [filters, labels])

  const highGwp = GWP_DATA.filter((g) => gwpValue(g, set) > 1000).length
  const kigali = GWP_DATA.filter((g) => g.category === 'HFC' || g.category === 'Refrigerant Blend').length
  const highest = GWP_DATA.reduce((m, g) => (gwpValue(g, set) > gwpValue(m, set) ? g : m), GWP_DATA[0])
  const methane = GWP_DATA.find((g) => g.id === 'gwp-002')

  const exportCsv = () => {
    downloadCsv(`gwp-values-${new Date().toISOString().slice(0, 10)}.csv`, [
      [...CSV_COLUMNS],
      ...rows.map((g) => CSV_COLUMNS.map((c) => g[c])),
    ])
    notify.success(t('gwp.exported', { count: rows.length }))
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: t('gwp.breadcrumbAdmin') }, { label: t('gwp.title') }]}
        title={t('gwp.title')}
        description={t('gwp.subtitle')}
        actions={
          <Button
            variant="secondary"
            icon={<Download className="h-4 w-4" />}
            onClick={exportCsv}
            disabled={rows.length === 0}
          >
            {t('gwp.actions.exportCsv')}
          </Button>
        }
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
          <SegmentedControl<GwpSet>
            aria-label={t('gwp.setLabel')}
            value={set}
            onChange={setSet}
            options={GWP_SETS.map((s) => ({ value: s, label: labels.set(s) }))}
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={set}
              variants={textSwapVariants}
              initial="initial"
              animate="enter"
              exit="exit"
              className="max-w-[65ch] text-small text-[var(--text-secondary)]"
            >
              {t(`gwp.sets.${set}.explain`)}
            </motion.p>
          </AnimatePresence>
        </div>
      </PageHeader>

      <div className="space-y-10">
        <StatLedger
          aria-label={t('gwp.kpi.label')}
          items={[
            {
              id: 'methane',
              label: t('gwp.kpi.methane'),
              value: methane ? gwpValue(methane, set) : null,
              format: 'number',
              precision: 1,
              tone: 'brand',
              hint: t('gwp.kpi.methaneHint'),
            },
            { id: 'high', label: t('gwp.kpi.highGwp'), value: highGwp, tone: 'warning', hint: labels.set(set) },
            { id: 'kigali', label: t('gwp.kpi.kigali'), value: kigali, hint: t('gwp.kpi.kigaliHint') },
            { id: 'max', label: t('gwp.kpi.highestGwp'), value: gwpValue(highest, set), hint: labels.gas(highest) },
          ]}
        />

        <GwpTable
          rows={rows}
          total={GWP_DATA.length}
          max={max}
          set={set}
          filters={filters}
          onFilters={setFilters}
          selectedId={sheet.open ? (sheet.gas?.id ?? null) : null}
          onOpen={(gas) => setSheet({ gas, open: true })}
          labels={labels}
        />

        <Section title={t('gwp.reference.title')} divided>
          <GwpReference />
        </Section>
      </div>

      <GwpDetailSheet
        gas={sheet.gas}
        open={sheet.open}
        set={set}
        labels={labels}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
      />
    </>
  )
}
