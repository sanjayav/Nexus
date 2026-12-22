import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import {
  EmptyState,
  Input,
  SegmentedControl,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tr,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { itemLabel } from '../../../lib/itemLabel'
import { sectionLabel } from '../../../components/value-entry/labels'
import { filterFigures, shortHash, type FigureRow, type FigureSection } from '../model'

type Show = 'approved' | 'all'

const GRI_SECTION = /^GRI (\d+): .+ (\d{4})$/

/** "GRI 303: Water and Effluents 2018" in the reader's language; other names via the shared dictionary. */
function useSectionName() {
  const { t, i18n } = useTranslation()
  return (name: string) => {
    const m = GRI_SECTION.exec(name)
    if (m && i18n.exists(`auditor.gri.${m[1]}`))
      return t('auditor.griSection', { code: m[1], name: t(`auditor.gri.${m[1]}`), year: m[2] })
    return sectionLabel(t, name)
  }
}

/** The disclosures of the cycle grouped by section; approved figures open their lineage. */
export default function FiguresTable({
  sections,
  selectedId,
  onOpen,
}: {
  sections: FigureSection[]
  selectedId: string | null
  onOpen: (row: FigureRow) => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const sectionName = useSectionName()
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>('approved')
  const shown = useMemo(
    () => filterFigures(sections, query, show === 'approved', i18n.language),
    [sections, query, show, i18n.language],
  )
  const filtered = query.trim() !== ''

  const toolbar = (
    <TableToolbar
      search={
        <Input
          size="sm"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('auditor.figures.search')}
          aria-label={t('auditor.figures.search')}
          icon={<Search className="h-3.5 w-3.5" aria-hidden />}
          className="sm:w-[280px]"
        />
      }
      filters={
        <SegmentedControl<Show>
          size="sm"
          aria-label={t('auditor.figures.showLabel')}
          value={show}
          onChange={setShow}
          options={[
            { value: 'approved', label: t('auditor.figures.showApproved') },
            { value: 'all', label: t('auditor.figures.showAll') },
          ]}
        />
      }
    />
  )

  const value = (r: FigureRow) => {
    if (r.total !== null) {
      return (
        <span className="whitespace-nowrap">
          <span className="font-medium text-[var(--text-primary)]">{f.number(r.total)}</span>
          {r.item.unit && <span className="ml-1 text-caption text-[var(--text-tertiary)]">{f.unit(r.item.unit)}</span>}
        </span>
      )
    }
    if (r.text)
      return <span className="line-clamp-1 max-w-[220px] text-left text-[var(--text-secondary)]">{r.text}</span>
    if (r.approvals.length > 0)
      return <span className="text-[var(--text-secondary)]">{t('auditor.figures.narrative')}</span>
    return <span className="text-[var(--text-tertiary)]">—</span>
  }

  return (
    <TableFrame toolbar={toolbar} maxHeight="min(70vh, 720px)">
      {shown.length === 0 ? (
        filtered ? (
          <EmptyState
            variant="filtered"
            density="compact"
            title={t('auditor.figures.filteredTitle')}
            body={t('auditor.figures.filteredBody')}
            onClearFilters={() => setQuery('')}
          />
        ) : (
          <EmptyState
            density="compact"
            art="noData"
            title={t('auditor.figures.emptyTitle')}
            body={t('auditor.figures.emptyBody')}
            cta={
              show === 'approved' ? { label: t('auditor.figures.showAll'), onClick: () => setShow('all') } : undefined
            }
          />
        )
      ) : (
        <Table className="min-w-[860px]">
          <thead>
            <tr>
              <Th sticky className="w-[96px]">
                {t('auditor.figures.cols.code')}
              </Th>
              <Th sticky>{t('auditor.figures.cols.disclosure')}</Th>
              <Th sticky numeric>
                {t('auditor.figures.cols.value')}
              </Th>
              <Th sticky numeric>
                {t('auditor.figures.cols.entities')}
              </Th>
              <Th sticky>{t('auditor.figures.cols.hash')}</Th>
              <Th sticky>{t('auditor.figures.cols.status')}</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((section) => (
              <Fragment key={section.name}>
                <tr className="hover:!bg-transparent">
                  <th
                    colSpan={6}
                    scope="colgroup"
                    className="!h-auto bg-[var(--bg-subtle)] !py-2 text-left text-caption font-medium text-[var(--text-secondary)]"
                  >
                    {sectionName(section.name)}
                  </th>
                </tr>
                {section.rows.map((r) => {
                  const approved = r.approvals.length > 0
                  const hash = r.approvals.length === 1 ? r.approvals[0].contentHash : null
                  const open = () => approved && onOpen(r)
                  return (
                    <Tr
                      key={r.item.id}
                      interactive={approved}
                      selected={selectedId === r.item.id}
                      tabIndex={approved ? 0 : undefined}
                      aria-label={approved ? t('auditor.figures.open', { code: r.item.gri_code }) : undefined}
                      onClick={open}
                      onKeyDown={(e) => {
                        if (approved && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault()
                          onOpen(r)
                        }
                      }}
                    >
                      <Td className="whitespace-nowrap font-mono text-caption !text-[var(--text-primary)]">
                        {r.item.gri_code}
                      </Td>
                      <Td className="max-w-[420px]">
                        <span className="line-clamp-2">{itemLabel(r.item, i18n.language)}</span>
                      </Td>
                      <Td numeric>{value(r)}</Td>
                      <Td numeric muted>
                        {approved ? f.number(r.approvals.length) : '—'}
                      </Td>
                      <Td className="whitespace-nowrap font-mono text-caption" title={hash ?? undefined}>
                        {hash
                          ? shortHash(hash, 8, 4)
                          : approved
                            ? t('auditor.view.entities', { count: r.approvals.length })
                            : '—'}
                      </Td>
                      <Td>
                        {approved ? (
                          <StatusPill status="approved" size="sm" />
                        ) : (
                          <StatusPill tone="neutral" size="sm">
                            {t('auditor.figures.notApproved')}
                          </StatusPill>
                        )}
                      </Td>
                    </Tr>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
