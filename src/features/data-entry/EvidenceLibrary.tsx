import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { useAssignments, useEntities } from '../../lib/queries'
import {
  Banner,
  Button,
  Input,
  PageHeader,
  SegmentedControl,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  TableToolbar,
} from '../../ui'
import { collapseMotion } from '../../ui/motion'
import type { QuestionAssignment } from './api'
import { evidenceRows, evidenceStats, type EvidenceView } from './evidence/model'
import EvidenceTable from './evidence/EvidenceTable'

/**
 * /data/evidence — every disclosure with files attached, and the submitted
 * values still missing them. Evidence lives on the assignment (the one
 * record a figure travels through); rows open its entry page, where files
 * are added. `?upload=1` (the "New → Evidence" shortcut) explains that.
 */
export default function EvidenceLibrary() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const assignments = useAssignments()
  const entities = useEntities()
  const [viewChoice, setView] = useState<EvidenceView | null>(null)
  const [search, setSearch] = useState('')
  const [showUploadPrompt, setShowUploadPrompt] = useState(() => searchParams.get('upload') === '1')

  // Consume the one-shot `?upload=1` handoff so a reload does not repeat it.
  useEffect(() => {
    if (searchParams.get('upload') !== '1') return
    const next = new URLSearchParams(searchParams)
    next.delete('upload')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const all = useMemo(() => assignments.data ?? [], [assignments.data])
  const stats = useMemo(() => evidenceStats(all), [all])
  // Until the user picks a view, open on the actionable one when nothing has evidence yet.
  const view: EvidenceView = viewChoice ?? (stats.disclosures === 0 && stats.missing > 0 ? 'missing' : 'attached')
  const rows = useMemo(() => evidenceRows(all, view, search, i18n.language), [all, view, search, i18n.language])
  const entityName = useMemo(() => {
    const byId = new Map((entities.data ?? []).map((e) => [e.id, e.name]))
    return (id: string) => byId.get(id) ?? ''
  }, [entities.data])
  const open = (a: QuestionAssignment) => {
    void navigate(`/data/entry/${encodeURIComponent(a.questionId)}?assignment=${encodeURIComponent(a.id)}`)
  }
  const loaded = assignments.isSuccess

  const description = !loaded
    ? t('evidence.description.loading')
    : stats.files === 0
      ? t('evidence.description.empty')
      : t('evidence.description.summary', {
          files: t('evidence.description.fileCount', { count: stats.files }),
          disclosures: t('evidence.description.disclosureCount', { count: stats.disclosures }),
        })

  return (
    <>
      <PageHeader title={t('evidence.title')} description={description} />

      <AnimatePresence initial={false}>
        {showUploadPrompt && (
          <motion.div {...collapseMotion}>
            <Banner
              tone="info"
              className="mb-6"
              title={t('evidence.uploadPrompt.title')}
              onDismiss={() => {
                setShowUploadPrompt(false)
              }}
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigate('/my-tasks')
                  }}
                >
                  {t('evidence.uploadPrompt.openMyTasks')}
                </Button>
              }
            >
              {t('evidence.uploadPrompt.body')}
            </Banner>
          </motion.div>
        )}
      </AnimatePresence>

      <StatLedger
        className="mb-8"
        loading={assignments.isPending}
        aria-label={t('evidence.stats.aria')}
        items={[
          {
            id: 'coverage',
            label: t('evidence.stats.coverage'),
            value: stats.coverage ?? '—',
            unit: stats.coverage === null ? undefined : '%',
            tone:
              stats.coverage === null
                ? 'neutral'
                : stats.coverage >= 90
                  ? 'success'
                  : stats.coverage >= 50
                    ? 'warning'
                    : 'danger',
            hint:
              stats.coverage === null
                ? t('evidence.stats.coverageNone')
                : t('evidence.stats.coverageHint', { count: stats.submitted }),
          },
          { id: 'files', label: t('evidence.stats.files'), value: stats.files, tone: 'brand' },
          { id: 'disclosures', label: t('evidence.stats.disclosures'), value: stats.disclosures, tone: 'neutral' },
          {
            id: 'missing',
            label: t('evidence.stats.missing'),
            value: stats.missing,
            tone: stats.missing > 0 ? 'danger' : 'success',
            hint: stats.missing > 0 ? t('evidence.stats.missingHint') : t('evidence.stats.missingNone'),
            onClick:
              stats.missing > 0
                ? () => {
                    setView('missing')
                  }
                : undefined,
          },
        ]}
      />

      <section className="table-frame" aria-label={t('evidence.tableAria')}>
        <div className="border-b border-[var(--border-subtle)] px-3 py-2.5">
          <TableToolbar
            search={
              <div className="w-full sm:w-[280px]">
                <Input
                  size="sm"
                  type="search"
                  icon={<Search className="h-3.5 w-3.5" aria-hidden />}
                  placeholder={t('evidence.search')}
                  aria-label={t('evidence.search')}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                  }}
                />
              </div>
            }
            filters={
              <SegmentedControl<EvidenceView>
                size="sm"
                aria-label={t('evidence.viewAria')}
                value={view}
                onChange={setView}
                options={[
                  {
                    value: 'attached',
                    label: loaded
                      ? t('evidence.view.attachedN', { count: stats.disclosures })
                      : t('evidence.view.attached'),
                  },
                  {
                    value: 'missing',
                    label: loaded ? t('evidence.view.missingN', { count: stats.missing }) : t('evidence.view.missing'),
                  },
                ]}
              />
            }
          />
        </div>
        <StateBoundary
          loading={assignments.isPending}
          error={assignments.error}
          hasData={assignments.data !== undefined}
          onRetry={() => void assignments.refetch()}
          errorState={{ title: t('evidence.error.title') }}
          empty={loaded && rows.length === 0}
          emptyState={
            search.trim()
              ? {
                  variant: 'filtered',
                  title: t('evidence.emptySearch'),
                  onClearFilters: () => {
                    setSearch('')
                  },
                }
              : view === 'missing'
                ? {
                    variant: 'cleared',
                    art: 'cleared',
                    title: t('evidence.emptyMissing.title'),
                    body: t('evidence.emptyMissing.body'),
                  }
                : {
                    art: 'upload',
                    title: t('evidence.empty.title'),
                    body: t('evidence.empty.body'),
                    cta: {
                      label: t('evidence.empty.cta'),
                      onClick: () => {
                        void navigate('/my-tasks')
                      },
                    },
                  }
          }
          compact
          skeleton={
            <div className="p-4">
              <SkeletonTable rows={6} cols={5} />
            </div>
          }
        >
          <div className="max-h-[min(70vh,720px)] overflow-auto">
            <EvidenceTable rows={rows} entityName={entityName} onOpen={open} />
          </div>
        </StateBoundary>
      </section>
    </>
  )
}
