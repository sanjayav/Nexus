import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { FileUp } from 'lucide-react'
import {
  Button,
  PageHeader,
  Section,
  SegmentedControl,
  SkeletonCard,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  notify,
} from '../../ui'
import { stagger } from '../../ui/motion'
import { errorMessage } from '../../lib/http/client'
import type { ConnectorAdapterInfo } from './api'
import { isConnectable, type SourceKey } from './model'
import { useConnectorCatalogue, useConnectorImports, useStartOAuth } from './queries'
import AdapterCard from './components/AdapterCard'
import ConnectionCard from './components/ConnectionCard'
import CsvImportSheet from './components/CsvImportSheet'
import RecentImportsTable from './components/RecentImportsTable'
import { useConnectorSummary } from './components/useConnectorSummary'

const ALL = 'all'

/**
 * /data/connectors — where activity data comes in: live connections to
 * source systems (OAuth), the integration catalogue, and CSV imports through
 * mapping templates. Imported rows land as draft activity data for review.
 */
export default function Connectors() {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const catalogue = useConnectorCatalogue()
  const imports = useConnectorImports()
  const startOAuth = useStartOAuth()
  const [category, setCategory] = useState(ALL)
  const [csvSource, setCsvSource] = useState<SourceKey | null | false>(false)
  const summary = useConnectorSummary(catalogue.data?.connections, imports.data)

  const connections = useMemo(
    () => (catalogue.data?.connections ?? []).filter((c) => c.status !== 'disabled'),
    [catalogue.data],
  )
  const connectionByProvider = new Map(connections.map((c) => [c.provider as string, c]))
  const { liveAdapters, categories, adapterById } = useMemo(() => {
    const all = catalogue.data?.adapters ?? []
    // Only what this deployment can connect, plus anything already connected.
    const connected = new Set(connections.map((c) => c.provider as string))
    const live = all.filter((a) => isConnectable(a) || connected.has(a.id))
    return {
      liveAdapters: live,
      categories: [...new Set(live.map((a) => a.category))],
      adapterById: new Map(all.map((a) => [a.id as string, a])),
    }
  }, [catalogue.data, connections])
  const shown = category === ALL ? liveAdapters : liveAdapters.filter((a) => a.category === category)
  const connecting = startOAuth.isPending ? startOAuth.variables : null

  const connect = async (a: ConnectorAdapterInfo) => {
    try {
      const { authorizationUrl } = await startOAuth.mutateAsync(a.id)
      // The provider takes over the browser and returns to /api/connectors/oauth/callback/:provider,
      // which redirects to /data/connectors/:connectionId.
      window.location.assign(authorizationUrl)
    } catch (e) {
      notify.error(t('connectorsPage.errors.startOAuth'), { description: errorMessage(e) })
    }
  }

  const openCsv = (source: SourceKey | null = null) => setCsvSource(source)

  return (
    <>
      <PageHeader
        title={t('connectorsPage.title')}
        description={t('connectorsPage.subtitle')}
        actions={
          <Button icon={<FileUp className="h-4 w-4" />} onClick={() => openCsv()}>
            {t('connectorsPage.csv.start')}
          </Button>
        }
      />

      <StatLedger className="mb-10" aria-label={t('connectorsPage.summary.aria')} items={summary} />

      <div className="space-y-10">
        {connections.length > 0 && (
          <Section title={t('connectorsPage.connections.heading')} description={t('connectorsPage.connections.intro')}>
            <motion.div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" {...stagger.container()}>
              {connections.map((c) => (
                <motion.div key={c.id} {...stagger.item} className="flex [&>*]:flex-1">
                  <ConnectionCard connection={c} adapter={adapterById.get(c.provider)} zh={zh} />
                </motion.div>
              ))}
            </motion.div>
          </Section>
        )}

        <Section
          id="integrations"
          title={t('connectorsPage.live.heading')}
          description={t('connectorsPage.live.intro')}
          actions={
            categories.length > 1 && (
              <SegmentedControl
                size="sm"
                aria-label={t('connectorsPage.live.filterAria')}
                value={category}
                onChange={setCategory}
                options={[
                  { value: ALL, label: t('connectorsPage.live.all') },
                  ...categories.map((c) => ({
                    value: c,
                    label: t(`connectorsPage.categories.${c}`, { defaultValue: c }),
                  })),
                ]}
              />
            )
          }
        >
          <StateBoundary
            loading={catalogue.isPending}
            error={catalogue.error}
            hasData={catalogue.data !== undefined}
            onRetry={() => void catalogue.refetch()}
            empty={catalogue.isSuccess && liveAdapters.length === 0}
            skeleton={
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
            }
            errorState={{ title: t('connectorsPage.live.errorTitle'), body: t('connectorsPage.live.errorBody') }}
            emptyState={{
              art: 'connect',
              title: t('connectorsPage.live.emptyTitle'),
              body: t('connectorsPage.live.emptyBody'),
              framed: true,
              density: 'compact',
            }}
          >
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((a) => (
                <AdapterCard
                  key={a.id}
                  adapter={a}
                  connection={connectionByProvider.get(a.id)}
                  zh={zh}
                  connecting={connecting === a.id}
                  onConnect={(x) => void connect(x)}
                />
              ))}
            </div>
          </StateBoundary>
        </Section>

        <Section
          id="csv-imports"
          title={t('connectorsPage.csv.heading')}
          description={t('connectorsPage.csv.intro')}
          actions={
            <Button variant="secondary" size="sm" icon={<FileUp className="h-3.5 w-3.5" />} onClick={() => openCsv()}>
              {t('connectorsPage.csv.start')}
            </Button>
          }
        >
          <StateBoundary
            loading={imports.isPending}
            error={imports.error}
            hasData={imports.data !== undefined}
            onRetry={() => void imports.refetch()}
            empty={imports.isSuccess && imports.data.length === 0}
            skeleton={<SkeletonTable rows={3} cols={6} framed />}
            errorState={{
              title: t('connectorsPage.recent.errorTitle'),
              body: t('connectorsPage.recent.errorBody'),
              density: 'compact',
            }}
            emptyState={{
              art: 'upload',
              title: t('connectorsPage.recent.emptyTitle'),
              body: t('connectorsPage.recent.emptyBody'),
              framed: true,
              density: 'compact',
              cta: {
                label: t('connectorsPage.csv.start'),
                onClick: () => openCsv(),
                icon: <FileUp className="h-3.5 w-3.5" />,
              },
            }}
          >
            {() => <RecentImportsTable imports={imports.data ?? []} />}
          </StateBoundary>
        </Section>
      </div>

      {csvSource !== false && <CsvImportSheet initialSource={csvSource} onClose={() => setCsvSource(false)} />}
    </>
  )
}
