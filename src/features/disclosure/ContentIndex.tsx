import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Download, PenLine } from 'lucide-react'
import { useFramework } from '../../lib/frameworks'
import { useFmt } from '../../lib/fmt'
import { FrameworkBadge } from '../../components/FrameworkBadge'
import JourneyBar from '../../components/JourneyBar'
import { Button, PageHeader, Skeleton, SkeletonTable, StateBoundary } from '../../ui'
import IndexHero from './contentIndex/IndexHero'
import IndexTable from './contentIndex/IndexTable'
import { useContentIndexModel } from './contentIndex/useContentIndexModel'
import { useContentIndex, useMaterialTopics } from './queries'

/** Frameworks whose index title / code column have their own wording; others use the generic copy. */
const NAMED_INDEX = new Set([
  'gri',
  'cn-sse',
  'cn-csds',
  'hkex-esg',
  'issb',
  'issb-s1',
  'issb-s2',
  'tcfd',
  'cdp',
  'cdp-2024',
  'cass-esg',
])
const CODE_PREFIX: Record<string, string> = { 'hkex-esg': 'HKEX-' }

/**
 * /reports/library — the content index of the active framework. Built from
 * assignments: every disclosure is fully reported, partially reported or
 * omitted, with its section, the material topic it answers and its approval
 * progress; each row opens the disclosure in the editor. Print-ready (the
 * index opens the published report), so reviewers can save it as a PDF.
 */
export default function ContentIndex() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const zh = i18n.language.startsWith('zh')
  const { active: framework } = useFramework()
  const index = useContentIndex(framework.id)
  const topics = useMaterialTopics()
  const rows = index.data ?? []
  const model = useContentIndexModel(rows, topics.data ?? [], framework.id, zh)

  const frameworkName = (zh && framework.nameZh) || framework.name
  const named = NAMED_INDEX.has(framework.id)
  const indexTitle = named
    ? t(`contentIndex.frameworks.${framework.id}.index`)
    : t('contentIndex.frameworks.fallbackIndex', { code: framework.code })
  const codeColumn = named ? t(`contentIndex.frameworks.${framework.id}.code`) : t('contentIndex.columns.code')
  const prefix = CODE_PREFIX[framework.id]
  const displayCode = (c: string) => (prefix && c.startsWith(prefix) ? c.slice(prefix.length) : c)
  const openEditor = () => navigate(`/disclosure-editor/${encodeURIComponent(framework.id)}`)

  return (
    <div>
      <PageHeader
        eyebrow={indexTitle}
        title={t('contentIndex.header.title')}
        description={t('contentIndex.header.description', { framework: frameworkName })}
        journey={
          <div className="no-print">
            <JourneyBar variant="compact" />
          </div>
        }
        meta={<FrameworkBadge size="md" />}
        actions={
          <div className="no-print flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => window.print()}
              disabled={rows.length === 0}
              icon={<Download className="h-4 w-4" aria-hidden />}
            >
              {t('contentIndex.actions.savePdf')}
            </Button>
            <Button onClick={openEditor} icon={<PenLine className="h-4 w-4" aria-hidden />}>
              {t('contentIndex.actions.openEditor')}
            </Button>
          </div>
        }
      />

      {/* Print-only heading (PDF output) */}
      <div className="mb-4 hidden print:block">
        <p className="type-h1">{t('contentIndex.print.title', { index: indexTitle, framework: frameworkName })}</p>
        <p className="text-caption text-[var(--text-secondary)]">
          {t('contentIndex.print.generated', { date: f.date(new Date()), count: model.visible.length })}
        </p>
      </div>

      <StateBoundary
        loading={index.isPending}
        error={index.error}
        hasData={index.data !== undefined}
        onRetry={() => void index.refetch()}
        empty={index.isSuccess && rows.length === 0}
        skeleton={<IndexSkeleton />}
        errorState={{ title: t('contentIndex.errorTitle') }}
        emptyState={{
          art: 'noData',
          title: t('contentIndex.empty.title', { index: indexTitle }),
          body: t('contentIndex.empty.body'),
          cta: { label: t('contentIndex.empty.cta'), to: '/admin/assignments' },
        }}
      >
        {() => (
          <>
            <IndexHero summary={model.summary} framework={frameworkName} />
            <IndexTable
              model={model}
              total={rows.length}
              frameworkId={framework.id}
              codeColumn={codeColumn}
              displayCode={displayCode}
            />
          </>
        )}
      </StateBoundary>
    </div>
  )
}

function IndexSkeleton() {
  return (
    <div className="space-y-10" aria-hidden>
      <div className="space-y-3">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-10 w-28" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-2.5 w-full max-w-[960px]" />
      </div>
      <div className="surface-paper p-4">
        <SkeletonTable rows={10} cols={5} />
      </div>
    </div>
  )
}
