import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, DeltaBar, StatusPill, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { itemLabel } from '../../../lib/itemLabel'
import type { VarianceFlag as Flag, VarianceRow } from './model'

const PAGE = 10
/** The inline bar saturates at ±50 %; the number beside it carries the exact value. */
const BAR_CAP = 50
const FLAG_FILL: Record<Flag, string> = {
  ok: 'var(--text-quaternary)',
  watch: 'var(--status-warning)',
  warn: 'var(--status-danger)',
  'no-baseline': 'var(--text-quaternary)',
}

export function VarianceFlag({ flag }: { flag: Flag }) {
  const { t } = useTranslation()
  const map = {
    ok: { tone: 'success', label: t('analytics.variance.flags.ok') },
    watch: { tone: 'warning', label: t('analytics.variance.flags.watch') },
    warn: { tone: 'danger', label: t('analytics.variance.flags.warn') },
    'no-baseline': { tone: 'neutral', label: t('analytics.variance.flags.noBaseline') },
  } as const
  return (
    <StatusPill tone={map[flag].tone} dot={flag === 'warn'}>
      {map[flag].label}
    </StatusPill>
  )
}

/** Approved figures against their most recent historical value, largest movement first. */
export default function VarianceTable({ rows }: { rows: VarianceRow[] }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, PAGE)
  return (
    <TableFrame
      footer={
        rows.length > PAGE ? (
          <>
            <span className="tabular-nums">
              {t('analytics.variance.showing', { shown: shown.length, total: rows.length })}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
              {all ? t('analytics.variance.showFewer') : t('analytics.variance.showAll', { count: rows.length })}
            </Button>
          </>
        ) : undefined
      }
    >
      <Table className="min-w-[680px]" data-testid="variance-table">
        <thead>
          <tr>
            <Th>{t('analytics.variance.columns.disclosure')}</Th>
            <Th numeric>{t('analytics.variance.columns.prior')}</Th>
            <Th numeric>{t('analytics.variance.columns.current')}</Th>
            <Th>{t('analytics.variance.columns.delta')}</Th>
            <Th>{t('analytics.variance.columns.assessment')}</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <Tr key={r.assignment.id} data-flag={r.flag}>
              <Td className="max-w-[360px]">
                <div className="text-caption font-medium tabular-nums text-[var(--text-tertiary)]">
                  {r.assignment.gri_code}
                </div>
                <div className="line-clamp-2 text-small font-medium text-[var(--text-primary)]">
                  {itemLabel(r.assignment, i18n.language)}
                </div>
              </Td>
              <Td numeric>
                {r.priorValue != null ? (
                  <>
                    <div className="text-[var(--text-secondary)]">{f.number(r.priorValue, { maxFraction: 1 })}</div>
                    <div className="text-caption text-[var(--text-tertiary)]">
                      {t('analytics.variance.fy', { year: r.priorYear })}
                    </div>
                  </>
                ) : (
                  <span className="text-[var(--text-quaternary)]">—</span>
                )}
              </Td>
              <Td numeric className="whitespace-nowrap font-medium text-[var(--text-primary)]">
                {f.number(r.value, { maxFraction: 1 })}
                {r.assignment.unit && (
                  <span className="ml-1 text-caption font-normal text-[var(--text-tertiary)]">
                    {f.unit(r.assignment.unit)}
                  </span>
                )}
              </Td>
              <Td>
                {r.delta == null ? (
                  <span className="text-[var(--text-quaternary)]">—</span>
                ) : (
                  <span className="flex items-center gap-3" title={t('analytics.variance.barAria')}>
                    <DeltaBar value={r.delta} cap={BAR_CAP} color={FLAG_FILL[r.flag]} />
                    <span className="w-16 text-right text-small font-medium tabular-nums text-[var(--text-primary)]">
                      {f.delta(r.delta, { percent: true })}
                    </span>
                  </span>
                )}
              </Td>
              <Td>
                <VarianceFlag flag={r.flag} />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </TableFrame>
  )
}
