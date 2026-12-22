import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, RotateCcw } from 'lucide-react'
import { errorMessage, saveBlob } from '../../lib/http/client'
import { useFmt } from '../../lib/fmt'
import {
  Banner,
  Button,
  EmptyState,
  PageHeader,
  SkeletonCard,
  SkeletonTable,
  StateBoundary,
  Tabs,
  notify,
} from '../../ui'
import { readIxbrlFacts } from './components/ixbrlFacts'
import FactTable, { type FactMeta } from './components/FactTable'
import CoverageTable from './ixbrl/CoverageTable'
import FilterBar from './ixbrl/FilterBar'
import ReadinessPanel from './ixbrl/ReadinessPanel'
import ValidationPanel from './ixbrl/ValidationPanel'
import { sameParams, useIxbrlPreview, useValidateIxbrl } from './ixbrl/queries'
import { useIxbrlParams } from './ixbrl/useIxbrlParams'

/**
 * /reports/ixbrl — the generated inline XBRL document: concept coverage and
 * validation state up front, then the tagged facts, the rendered document,
 * concept coverage and the validation report. The preview API requires a
 * `reports.view` permission. Parameters live in the URL; the document is
 * generated for the parameters in force when the page opened and regenerated
 * on demand.
 */
type TabKey = 'facts' | 'preview' | 'coverage' | 'validation'

export default function IXBRLPreview() {
  const { t } = useTranslation()
  const f = useFmt()
  const { params, frameworksText, setParam } = useIxbrlParams()
  const [generatedFor, setGeneratedFor] = useState(params)
  const [tab, setTab] = useState<TabKey>('facts')
  const frameworksRef = useRef<HTMLInputElement>(null)

  const preview = useIxbrlPreview(generatedFor)
  const validate = useValidateIxbrl()
  const result = preview.data ?? null
  const validation = result && validate.data && validate.variables === result.xhtml ? validate.data : null
  const generating = preview.isFetching

  const facts = useMemo(() => (result ? readIxbrlFacts(result.xhtml) : []), [result])
  const meta = useMemo(() => {
    const m = new Map<string, FactMeta>()
    for (const c of result?.coverage ?? [])
      m.set(c.conceptId, { label: c.label, framework: c.framework, griCode: c.griCode })
    return m
  }, [result])

  const stale = !sameParams(generatedFor, params)
  const isEmpty = Boolean(result && result.concepts === 0 && facts.length === 0)

  const regenerate = () => {
    if (stale) setGeneratedFor(params)
    else void preview.refetch()
  }

  const runValidation = () => {
    if (!result) return
    validate.mutate(result.xhtml, {
      onSuccess: (v) => {
        setTab('validation')
        if (v.valid) notify.success(t('ixbrl.validation.valid'))
        else notify.warning(t('ixbrl.validation.failedToast', { count: v.errors.length }))
      },
      onError: (e) => notify.error(t('ixbrl.errors.validate'), { description: errorMessage(e) }),
    })
  }

  const download = () => {
    if (!result) return
    const file = `nexus-${generatedFor.year}-${generatedFor.frameworks.join('-')}.xhtml`
    saveBlob(new Blob([result.xhtml], { type: 'application/xhtml+xml' }), file)
    notify.success(t('ixbrl.toast.downloaded', { file }))
  }

  const issueCount = validation ? validation.errors.length + validation.warnings.length : undefined

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: t('ixbrl.breadcrumbReports'), to: '/reports' }, { label: t('ixbrl.breadcrumb') }]}
        title={t('ixbrl.title', { year: generatedFor.year })}
        description={
          result
            ? t('ixbrl.summary', {
                concepts: f.number(result.concepts),
                contexts: f.number(result.contexts),
                units: f.number(result.units),
                warnings: f.number(result.warnings.length),
              })
            : t('ixbrl.emptyDescription')
        }
        actions={
          <>
            <Button
              variant="secondary"
              onClick={regenerate}
              loading={generating}
              disabled={generating}
              icon={generating ? undefined : <RotateCcw className="h-4 w-4" />}
            >
              {generating ? t('ixbrl.actions.generating') : t('ixbrl.actions.regenerate')}
            </Button>
            <Button onClick={download} disabled={!result || isEmpty} icon={<Download className="h-4 w-4" />}>
              {t('ixbrl.actions.download')}
            </Button>
          </>
        }
      >
        <FilterBar
          params={params}
          frameworksText={frameworksText}
          onParam={setParam}
          stale={stale}
          generating={generating}
          onRegenerate={regenerate}
          frameworksRef={frameworksRef}
        />
      </PageHeader>

      <StateBoundary
        loading={preview.isPending}
        hasData={Boolean(result)}
        error={result ? null : preview.error}
        onRetry={() => void preview.refetch()}
        errorState={{ title: t('ixbrl.errors.generateTitle'), body: t('ixbrl.errors.generateBody') }}
        empty={isEmpty}
        emptyState={{
          title: t('ixbrl.empty.title', { year: generatedFor.year }),
          body: t('ixbrl.empty.body'),
          cta: { label: t('ixbrl.empty.cta'), onClick: () => frameworksRef.current?.focus() },
        }}
        skeleton={
          <div className="space-y-10">
            <SkeletonCard />
            <SkeletonTable rows={6} cols={5} framed />
          </div>
        }
      >
        {result && (
          <div
            className={`space-y-10 transition-opacity duration-fast ease-out ${preview.isPlaceholderData ? 'opacity-60' : ''}`}
          >
            <div className="space-y-4">
              {preview.error && (
                <Banner
                  tone="danger"
                  title={t('ixbrl.errors.generate')}
                  action={
                    <Button size="xs" variant="secondary" onClick={() => void preview.refetch()}>
                      {t('ixbrl.actions.regenerate')}
                    </Button>
                  }
                >
                  {errorMessage(preview.error)}
                </Banner>
              )}
              {generatedFor.includeUnapproved && <Banner tone="warning">{t('ixbrl.unapprovedNote')}</Banner>}
              {result.warnings.length > 0 && (
                <Banner tone="warning" title={t('ixbrl.generatorWarnings', { count: result.warnings.length })}>
                  {result.warnings.join(t('ixbrl.sep'))}
                </Banner>
              )}
              <ReadinessPanel
                result={result}
                factCount={facts.length}
                validation={validation}
                validating={validate.isPending}
                onValidate={runValidation}
                onReview={() => setTab('validation')}
              />
            </div>

            <section aria-label={t('ixbrl.tabs.label')} className="space-y-4">
              <Tabs
                variant="underline"
                aria-label={t('ixbrl.tabs.label')}
                activeTab={tab}
                onChange={(id) => setTab(id as TabKey)}
                tabs={[
                  { id: 'facts', label: t('ixbrl.tabs.facts'), count: facts.length },
                  { id: 'preview', label: t('ixbrl.tabs.preview') },
                  { id: 'coverage', label: t('ixbrl.tabs.coverage'), count: result.coverage.length },
                  { id: 'validation', label: t('ixbrl.tabs.validation'), count: issueCount },
                ]}
              />
              <div role="tabpanel" aria-label={t(`ixbrl.tabs.${tab}`)}>
                {tab === 'facts' &&
                  (facts.length > 0 ? (
                    <FactTable facts={facts} meta={meta} />
                  ) : (
                    <EmptyState
                      framed
                      density="compact"
                      title={t('ixbrl.facts.none')}
                      body={t('ixbrl.facts.noneBody')}
                    />
                  ))}
                {tab === 'preview' && (
                  <div className="table-frame bg-[var(--bg-secondary)] p-3 sm:p-4">
                    <iframe
                      title={t('ixbrl.iframeTitle')}
                      srcDoc={result.xhtml}
                      sandbox=""
                      className="h-[70vh] w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)]"
                    />
                    <p className="mt-2 text-caption text-[var(--text-tertiary)]">{t('ixbrl.previewNote')}</p>
                  </div>
                )}
                {tab === 'coverage' && <CoverageTable coverage={result.coverage} />}
                {tab === 'validation' && (
                  <ValidationPanel validation={validation} validating={validate.isPending} onValidate={runValidation} />
                )}
              </div>
            </section>
          </div>
        )}
      </StateBoundary>
    </>
  )
}
