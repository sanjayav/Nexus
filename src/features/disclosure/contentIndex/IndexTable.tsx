import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, CheckCircle2, CircleDashed, MinusCircle, Search } from 'lucide-react'
import type { ReactElement } from 'react'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import {
  Button,
  EmptyState,
  Input,
  Progress,
  SegmentedControl,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tr,
  type PillTone,
} from '../../../ui'
import type { ContentIndexRow } from '../api'
import { baseCode, editorHref, type ContentIndexModel, type StatusFilter } from './useContentIndexModel'

const STATUS_META: Record<ContentIndexRow['status'], { tone: PillTone; icon: ReactElement }> = {
  fully: { tone: 'success', icon: <CheckCircle2 /> },
  partially: { tone: 'info', icon: <CircleDashed /> },
  omitted: { tone: 'neutral', icon: <MinusCircle /> },
}

interface IndexTableProps {
  model: ContentIndexModel
  total: number
  frameworkId: string
  codeColumn: string
  /** Strips a framework prefix from codes (e.g. "HKEX-"). */
  displayCode: (code: string) => string
}

/** The index itself: search, status and material filters, one row per disclosure with its approval progress and a way into the editor. */
export default function IndexTable({ model: m, total, frameworkId, codeColumn, displayCode }: IndexTableProps) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const s = m.summary

  const toolbar = (
    <TableToolbar
      search={
        <Input
          type="search"
          size="sm"
          id="content-index-search"
          aria-label={t('contentIndex.filters.searchAria')}
          placeholder={t('contentIndex.filters.searchPlaceholder')}
          value={m.query}
          onChange={(e) => m.setQuery(e.target.value)}
          icon={<Search aria-hidden />}
          className="w-full sm:w-[280px]"
        />
      }
      filters={
        <>
          <SegmentedControl<StatusFilter>
            size="sm"
            aria-label={t('contentIndex.filters.statusAria')}
            value={m.status}
            onChange={m.setStatus}
            options={[
              { value: 'all', label: t('contentIndex.filters.allCount', { count: s.total }) },
              { value: 'fully', label: t('contentIndex.filters.fullyCount', { count: s.fully }) },
              { value: 'partially', label: t('contentIndex.filters.partiallyCount', { count: s.partially }) },
              { value: 'omitted', label: t('contentIndex.filters.omittedCount', { count: s.omitted }) },
            ]}
          />
          <Button
            size="sm"
            variant={m.materialOnly ? 'secondary' : 'outline'}
            aria-pressed={m.materialOnly}
            onClick={() => m.setMaterialOnly(!m.materialOnly)}
            icon={m.materialOnly ? <Check className="h-3.5 w-3.5" aria-hidden /> : undefined}
            className="whitespace-nowrap"
          >
            {t('contentIndex.filters.materialOnly')}
          </Button>
        </>
      }
    />
  )

  const footer = m.filtersOn ? (
    <>
      <span className="tabular-nums">
        {t('contentIndex.filters.showing', { n: f.number(m.visible.length), total: f.number(total) })}
      </span>
      <Button variant="link" size="sm" onClick={m.clear}>
        {t('contentIndex.filters.clear')}
      </Button>
    </>
  ) : (
    <span className="tabular-nums">{t('contentIndex.footer.count', { count: total })}</span>
  )

  return (
    <TableFrame
      toolbar={<div className="no-print">{toolbar}</div>}
      footer={<div className="no-print flex w-full items-center justify-between gap-3">{footer}</div>}
      className="print:border-0 print:shadow-none"
    >
      {m.visible.length === 0 ? (
        <EmptyState variant="filtered" onClearFilters={m.clear} density="compact" />
      ) : (
        <Table className="min-w-[720px] print:min-w-0">
          <thead>
            <tr>
              <Th sticky className="w-[112px]">
                {codeColumn}
              </Th>
              <Th sticky>{t('contentIndex.columns.disclosure')}</Th>
              <Th sticky className="hidden w-[200px] md:table-cell print:table-cell">
                {m.singleSection ? t('contentIndex.columns.topic') : t('contentIndex.columns.section')}
              </Th>
              <Th sticky className="hidden w-[170px] lg:table-cell print:table-cell">
                {t('contentIndex.columns.materialTopic')}
              </Th>
              <Th sticky className="w-[120px]">
                {t('contentIndex.columns.status')}
              </Th>
              <Th sticky className="w-[140px] print:hidden">
                {t('contentIndex.columns.approved')}
              </Th>
              <Th sticky className="w-[48px] print:hidden">
                <span className="sr-only">{t('contentIndex.columns.open')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {m.visible.map((r) => {
              const topic = m.topicByCode.get(baseCode(r.gri_code))
              const meta = STATUS_META[r.status]
              const href = editorHref(frameworkId, r)
              const label = itemLabel(r, i18n.language)
              return (
                <Tr key={r.id} className="group">
                  <Td className="whitespace-nowrap align-top font-mono text-caption">{displayCode(r.gri_code)}</Td>
                  <Td className="max-w-[420px] align-top print:max-w-none">
                    <Link
                      to={href}
                      title={label}
                      className="block truncate font-medium text-[var(--text-primary)] underline-offset-2 hover:underline print:whitespace-normal"
                    >
                      {label}
                    </Link>
                    <span className="mt-0.5 block truncate text-caption text-[var(--text-tertiary)] md:hidden print:hidden">
                      {m.sectionOf(r)}
                    </span>
                  </Td>
                  <Td
                    muted
                    className="hidden max-w-[200px] truncate align-top md:table-cell print:table-cell print:whitespace-normal"
                    title={m.sectionOf(r)}
                  >
                    {m.sectionOf(r)}
                  </Td>
                  <Td className="hidden max-w-[170px] truncate align-top lg:table-cell print:table-cell print:whitespace-normal">
                    {topic ? topic.topic_name : <span className="text-[var(--text-quaternary)]">—</span>}
                  </Td>
                  <Td className="align-top">
                    <StatusPill tone={meta.tone} icon={meta.icon} size="sm">
                      {t(`contentIndex.status.${r.status}`)}
                    </StatusPill>
                  </Td>
                  <Td className="align-top print:hidden">
                    {r.total === 0 ? (
                      <span className="text-caption text-[var(--text-tertiary)]">
                        {t('contentIndex.progress.unassigned')}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Progress
                          size="xs"
                          value={(r.approved / r.total) * 100}
                          tone={r.approved === r.total ? 'success' : 'brand'}
                          label={t('contentIndex.progress.aria', { approved: r.approved, total: r.total })}
                          className="w-16"
                        />
                        <span className="text-caption tabular-nums text-[var(--text-secondary)]">
                          {f.number(r.approved)}/{f.number(r.total)}
                        </span>
                      </div>
                    )}
                  </Td>
                  <Td className="align-top text-right print:hidden">
                    <Link
                      to={href}
                      aria-label={t('contentIndex.actions.openRow', { code: displayCode(r.gri_code) })}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-tertiary)] opacity-0 transition-opacity duration-micro hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <ArrowUpRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </TableFrame>
  )
}
