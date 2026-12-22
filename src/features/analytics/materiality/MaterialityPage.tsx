import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import {
  Button,
  PageHeader,
  StatLedger,
  StateBoundary,
  SkeletonLedger,
  SkeletonTable,
  Tabs,
  notify,
  useConfirm,
} from '../../../ui'
import { FrameworkBadge } from '../../../components/FrameworkBadge'
import { useFramework } from '../../../lib/frameworks'
import { useOrgMarket } from '../../../lib/queries'
import { useAuth } from '../../../lib/session'
import { hasPermission } from '../../../lib/rbac'
import { errorMessage } from '../../../lib/http/client'
import { CN_SSE_TOPICS, cnSseCodeOf } from '../components/cnSseTopics'
import type { Topic } from './api'
import { summarise, thresholdOf, topicLabel, topicsForFramework } from './model'
import { useCreateTopic, useFinalizeMateriality, useMateriality, useSaveTopic } from './queries'
import TopicsTab from './TopicsTab'
import CnSseTab from './CnSseTab'
import IrosTab from './IrosTab'
import StakeholdersTab from './StakeholdersTab'
import MatrixTab from './MatrixTab'

type Tab = 'topics' | 'cnsse' | 'iros' | 'stakeholders' | 'matrix'

/**
 * /admin/materiality — the double materiality assessment: topics in scope and
 * their scores, the CN-SSE 21-topic view (China market), IROs, stakeholder
 * concern and the matrix. Finalising stamps the verdict that scopes the report.
 */
export default function MaterialityPage() {
  const { t } = useTranslation()
  const { active: framework } = useFramework()
  const { permissions } = useAuth()
  const market = useOrgMarket()
  const confirm = useConfirm()
  const q = useMateriality()
  const saveTopic = useSaveTopic()
  const createTopic = useCreateTopic()
  const finalize = useFinalizeMateriality()
  const [tab, setTab] = useState<Tab>('topics')
  const canEdit = hasPermission(permissions, 'admin.org')
  const cnSse = market.cnSse

  const topics = useMemo(() => topicsForFramework(q.data?.topics ?? [], framework.id), [q.data, framework.id])
  const iros = useMemo(() => {
    const ids = new Set(topics.map((tp) => tp.id))
    return (q.data?.iros ?? []).filter((i) => ids.has(i.topic_id))
  }, [q.data, topics])
  const threshold = thresholdOf(topics)
  const sum = summarise(topics)
  const mappedCn = new Set(topics.map((tp) => cnSseCodeOf(tp.linked_gri_codes)).filter(Boolean)).size

  const onSave = useCallback(
    (topic: Topic, patch: Partial<Topic>) => {
      saveTopic.mutate(
        { topic, patch },
        { onError: (e) => notify.error(t('materiality.errors.updateTitle'), { description: errorMessage(e) }) },
      )
    },
    [saveTopic, t],
  )

  const onCreate = useCallback(
    (i: { name: string; category: string; linked?: string[] }) =>
      createTopic.mutateAsync({ frameworkId: framework.id, ...i }).then(
        () => {
          notify.success(t('materiality.toast.added', { topic: topicLabel(i.name, t) }))
        },
        (e: unknown) => {
          notify.error(t('materiality.errors.createTitle'), { description: errorMessage(e) })
          throw e
        },
      ),
    [createTopic, framework.id, t],
  )

  const onFinalize = async () => {
    const ok = await confirm({
      title: t('materiality.finalizeSheet.title'),
      description: t('materiality.finalizeSheet.body', { assessed: sum.scored, total: sum.total, threshold }),
      confirmLabel: t('materiality.matrix.finalize'),
      icon: <Lock className="h-5 w-5" />,
    })
    if (!ok) return
    finalize.mutate(undefined, {
      onSuccess: (r) =>
        notify.success(t('materiality.finalized'), {
          description: t('materiality.finalizedCounts', { material: r.material, not: r.notMaterial }),
        }),
      onError: (e) => notify.error(t('materiality.errors.finalizeTitle'), { description: errorMessage(e) }),
    })
  }

  const tabs: Tab[] = cnSse
    ? ['topics', 'cnsse', 'iros', 'stakeholders', 'matrix']
    : ['topics', 'iros', 'stakeholders', 'matrix']

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: t('materiality.crumbStrategy') }, { label: t('materiality.crumbSelf') }]}
        eyebrow={t('materiality.eyebrow')}
        title={t('materiality.title')}
        description={t('materiality.description')}
        meta={<FrameworkBadge size="md" />}
        actions={
          canEdit && (
            <Button
              onClick={() => void onFinalize()}
              loading={finalize.isPending}
              disabled={sum.scored === 0}
              icon={<Lock className="h-4 w-4" />}
              data-testid="materiality-finalize"
            >
              {t('materiality.matrix.finalize')}
            </Button>
          )
        }
      >
        <Tabs
          variant="underline"
          aria-label={t('materiality.tabsAria')}
          activeTab={tab}
          onChange={(id) => setTab(id as Tab)}
          tabs={tabs.map((k) => ({ id: k, label: t(`materiality.tabs.${k}`) }))}
        />
      </PageHeader>

      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        hasData={q.data !== undefined}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonTable rows={6} framed />
          </div>
        }
        errorState={{ title: t('materiality.errors.loadTitle') }}
      >
        {() => (
          <div className="space-y-10">
            <div className="space-y-4">
              <p className="text-lead max-w-[65ch] text-[var(--text-secondary)]" data-testid="materiality-lead">
                {sum.total === 0
                  ? t('materiality.lead.empty')
                  : t('materiality.lead.summary', { scored: sum.scored, total: sum.total, material: sum.material })}
              </p>
              <StatLedger
                aria-label={t('materiality.ledger.aria')}
                items={[
                  { id: 'topics', label: t('materiality.ledger.topics'), value: sum.total, tone: 'brand' },
                  {
                    id: 'assessed',
                    label: t('materiality.ledger.assessed'),
                    value: sum.scored,
                    tone: sum.scored === sum.total && sum.total > 0 ? 'success' : 'warning',
                    hint: t('materiality.ledger.assessedHint', { total: sum.total }),
                  },
                  {
                    id: 'material',
                    label: t('materiality.ledger.material'),
                    value: sum.material,
                    tone: 'success',
                    hint: t('materiality.ledger.materialHint'),
                  },
                  cnSse
                    ? {
                        id: 'cnsse',
                        label: t('materiality.ledger.cnsse'),
                        value: `${mappedCn} / ${CN_SSE_TOPICS.length}`,
                        tone: mappedCn === CN_SSE_TOPICS.length ? 'success' : 'info',
                        hint: t('materiality.ledger.cnsseHint'),
                        onClick: () => setTab('cnsse'),
                      }
                    : {
                        id: 'iros',
                        label: t('materiality.ledger.iros'),
                        value: iros.length,
                        tone: 'neutral',
                        hint: t('materiality.ledger.irosHint'),
                        onClick: () => setTab('iros'),
                      },
                ]}
              />
            </div>
            <div role="tabpanel" aria-label={t(`materiality.tabs.${tab}`)}>
              {tab === 'topics' && <TopicsTab topics={topics} cnSse={cnSse} onSave={onSave} onCreate={onCreate} />}
              {tab === 'cnsse' && (
                <CnSseTab topics={topics} threshold={threshold} onSave={onSave} onCreate={onCreate} />
              )}
              {tab === 'iros' && <IrosTab topics={topics} iros={iros} canEdit={canEdit} />}
              {tab === 'stakeholders' && (
                <StakeholdersTab topics={topics} ratings={q.data?.stakeholders ?? []} canEdit={canEdit} />
              )}
              {tab === 'matrix' && <MatrixTab topics={topics} threshold={threshold} cnSse={cnSse} />}
            </div>
          </div>
        )}
      </StateBoundary>
    </div>
  )
}
