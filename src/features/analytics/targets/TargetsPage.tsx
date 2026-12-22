import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import {
  Banner,
  Button,
  PageHeader,
  Section,
  SegmentedControl,
  Select,
  SkeletonCard,
  SkeletonLedger,
  StatLedger,
  StateBoundary,
  StatusPill,
  notify,
  useConfirm,
} from '../../../ui'
import { stagger } from '../../../ui/motion'
import JargonTooltip from '../../../components/JargonTooltip'
import { useFramework } from '../../../lib/frameworks'
import { useOrgData } from '../../../lib/queries'
import { useAuth } from '../../../lib/session'
import { hasPermission } from '../../../lib/rbac'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import type { OrgTarget } from '../api'
import TargetGapChart from '../components/TargetGapChart'
import { computeTargetGap, scopesCovered, type TargetGap } from '../components/targetGap'
import useEmissionsActuals, { actualsFor } from '../components/useEmissionsActuals'
import {
  groupByKind,
  kindHelper,
  kindLabel,
  kindOf,
  primaryTarget,
  scopeLabel,
  summariseTargets,
  toInput,
  type TargetForm,
} from './model'
import { useRemoveTarget, useSaveTarget, useTargets } from './queries'
import TargetCard from './TargetCard'
import TargetEditor from './TargetEditor'

/**
 * /admin/targets — the organisation's climate targets. Leads with the
 * pathway of one target (actuals against a straight line to the target) and
 * a plain on-track sentence; the targets themselves follow, grouped by kind.
 */
export default function TargetsPage() {
  const { t } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const { active: framework } = useFramework()
  const { permissions } = useAuth()
  const canEdit = hasPermission(permissions, 'admin.org')
  const q = useTargets()
  const save = useSaveTarget()
  const remove = useRemoveTarget()
  const { data: orgData } = useOrgData()
  const actuals = useEmissionsActuals(orgData?.assignments ?? null)
  const [editing, setEditing] = useState<OrgTarget | 'new' | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const targets = useMemo(() => q.data ?? [], [q.data])
  const gaps = useMemo(() => {
    const m = new Map<string, TargetGap>()
    for (const tg of targets)
      m.set(tg.id, computeTargetGap(tg, actualsFor(actuals.history, scopesCovered(tg.scope_coverage))))
    return m
  }, [targets, actuals.history])
  const primary = primaryTarget(targets, selected)
  const gap = primary ? (gaps.get(primary.id) ?? null) : null
  const sum = summariseTargets(targets)
  const unit = primary?.baseline_unit || 'tCO2e'

  const onSave = (form: TargetForm) => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    save.mutate(toInput(form, framework.id, id), {
      onSuccess: () => {
        notify.success(id ? t('climateTargets.toast.updated') : t('climateTargets.toast.created'))
        setEditing(null)
      },
      onError: (e) => notify.error(t('climateTargets.toast.saveFailed'), { description: errorMessage(e) }),
    })
  }

  const onRemove = async (target: OrgTarget) => {
    const ok = await confirm({
      title: t('climateTargets.remove.title'),
      description: (
        <Trans
          i18nKey="climateTargets.remove.body"
          values={{ label: target.label }}
          components={{ strong: <strong className="text-[var(--text-primary)]" /> }}
        />
      ),
      confirmLabel: t('climateTargets.remove.confirm'),
      cancelLabel: t('climateTargets.remove.keep'),
      tone: 'destructive',
    })
    if (!ok) return
    remove.mutate(target.id, {
      onSuccess: () => {
        notify.success(t('climateTargets.toast.removed', { label: target.label }))
        if (selected === target.id) setSelected(null)
      },
      onError: (e) => notify.error(t('climateTargets.toast.removeFailed'), { description: errorMessage(e) }),
    })
  }

  const lead =
    !primary || !gap
      ? null
      : gap.onTrack == null
        ? t('climateTargets.lead.noActuals', { label: primary.label, year: primary.baseline_year })
        : gap.onTrack
          ? t('climateTargets.lead.onTrack', {
              label: primary.label,
              value: f.value(Math.abs(gap.gap ?? 0), unit, { compact: true }),
              year: gap.latestYear,
            })
          : t('climateTargets.lead.behind', {
              label: primary.label,
              value: f.value(gap.gap ?? 0, unit, { compact: true }),
              year: gap.latestYear,
              required: f.value(gap.requiredAnnual, unit, { compact: true }),
            })

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: t('climateTargets.breadcrumbs.strategy') },
          { label: t('climateTargets.breadcrumbs.climateTargets') },
        ]}
        eyebrow={t('climateTargets.eyebrow')}
        title={t('climateTargets.title')}
        subtitle={
          <>
            {t('climateTargets.subtitleBefore')}
            <JargonTooltip term="SBTi">{t('climateTargets.sbtiTooltip')}</JargonTooltip>
            {t('climateTargets.subtitleAfter')}
          </>
        }
        actions={
          canEdit && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
              {t('climateTargets.addTarget')}
            </Button>
          )
        }
      />

      <StateBoundary
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        hasData={q.data !== undefined}
        empty={targets.length === 0}
        skeleton={
          <div className="space-y-8">
            <SkeletonLedger items={4} />
            <SkeletonCard />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          </div>
        }
        errorState={{ title: t('climateTargets.loadError.title') }}
        emptyState={{
          art: 'target',
          title: t('climateTargets.empty.title'),
          body: t('climateTargets.empty.body'),
          cta: canEdit
            ? {
                label: t('climateTargets.empty.addFirst'),
                onClick: () => setEditing('new'),
                icon: <Plus className="h-4 w-4" />,
              }
            : undefined,
        }}
      >
        {() => (
          <div className="space-y-10">
            <div className="space-y-4">
              {lead && (
                <p className="max-w-[65ch] text-lead text-[var(--text-secondary)]" data-testid="targets-lead">
                  {lead}
                </p>
              )}
              <StatLedger
                aria-label={t('climateTargets.ledger.aria')}
                items={[
                  { id: 'count', label: t('climateTargets.ledger.targets'), value: sum.total, tone: 'brand' },
                  {
                    id: 'validated',
                    label: t('climateTargets.ledger.validated'),
                    value: sum.validated,
                    tone: sum.validated > 0 ? 'success' : 'neutral',
                    hint: t('climateTargets.ledger.validatedHint'),
                  },
                  {
                    id: 'gap',
                    label: t('climateTargets.ledger.gap'),
                    value: gap?.gap != null ? Math.abs(gap.gap) : null,
                    format: 'compact',
                    unit: gap?.gap != null ? f.unit(unit) : undefined,
                    tone: gap?.gap == null ? 'neutral' : gap.gap > 0 ? 'danger' : 'success',
                    hint:
                      gap?.gap == null
                        ? t('climateTargets.ledger.noActuals')
                        : gap.gap > 0
                          ? t('climateTargets.ledger.behind')
                          : t('climateTargets.ledger.ahead'),
                  },
                  {
                    id: 'next',
                    label: t('climateTargets.ledger.nextMilestone'),
                    value: sum.nextYear != null ? String(sum.nextYear) : '—',
                    tone: 'neutral',
                    hint:
                      sum.yearsLeft != null
                        ? t('climateTargets.ledger.yearsLeft', { count: sum.yearsLeft })
                        : undefined,
                  },
                ]}
              />
            </div>

            {primary && gap && (
              <Section
                title={t('climateTargets.pathway.title')}
                description={t('climateTargets.pathway.subtitle')}
                actions={
                  targets.length > 1 && <TargetPicker targets={targets} value={primary.id} onChange={setSelected} />
                }
              >
                <TargetGapChart
                  key={primary.id}
                  gap={gap}
                  height={300}
                  title={primary.label}
                  subtitle={`${kindLabel(t, kindOf(primary.kind))} · ${scopeLabel(t, primary.scope_coverage)} · ${t('climateTargets.pathway.baselineTo', { from: primary.baseline_year, to: primary.target_year })}`}
                  actions={
                    gap.onTrack == null ? (
                      <StatusPill tone="neutral">{t('climateTargets.pathway.noActuals')}</StatusPill>
                    ) : (
                      <StatusPill tone={gap.onTrack ? 'success' : 'danger'} dot>
                        {gap.onTrack ? t('climateTargets.pathway.onTrack') : t('climateTargets.pathway.behind')}
                      </StatusPill>
                    )
                  }
                  footnote={
                    gap.onTrack == null ? (
                      t('climateTargets.pathway.noActualsBody')
                    ) : (
                      <span>
                        {t('climateTargets.pathway.required')}{' '}
                        <strong className="tabular-nums text-[var(--text-primary)]">
                          {f.value(gap.requiredAnnual, unit, { compact: true })}
                        </strong>
                        {t('climateTargets.pathway.perYear')}
                      </span>
                    )
                  }
                />
              </Section>
            )}

            <motion.div className="space-y-10" {...stagger.container()}>
              {groupByKind(targets).map(({ kind, items }) => (
                <Section key={kind} title={kindLabel(t, kind)} description={kindHelper(t, kind)}>
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {items.map((tg) => (
                      <TargetCard
                        key={tg.id}
                        target={tg}
                        gap={gaps.get(tg.id) ?? null}
                        selected={tg.id === primary?.id && targets.length > 1}
                        canEdit={canEdit}
                        onEdit={() => setEditing(tg)}
                        onRemove={() => void onRemove(tg)}
                      />
                    ))}
                  </div>
                </Section>
              ))}
            </motion.div>
          </div>
        )}
      </StateBoundary>

      <Banner tone="info" className="mt-10">
        <Trans
          i18nKey="climateTargets.tip"
          components={{ lead: <strong className="text-[var(--text-primary)]" />, b: <strong /> }}
        />
      </Banner>

      <TargetEditor
        open={editing !== null}
        initial={editing && editing !== 'new' ? editing : null}
        busy={save.isPending}
        onCancel={() => setEditing(null)}
        onSave={onSave}
      />
    </div>
  )
}

/** Which target the pathway shows: a segmented switch for a few, a select for many. */
function TargetPicker({
  targets,
  value,
  onChange,
}: {
  targets: OrgTarget[]
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  const options = targets.map((tg) => ({ value: tg.id, label: tg.label }))
  if (targets.length <= 3) {
    return (
      <SegmentedControl
        size="sm"
        aria-label={t('climateTargets.pathway.pick')}
        value={value}
        onChange={onChange}
        options={options}
      />
    )
  }
  return (
    <div className="w-64">
      <Select
        size="sm"
        aria-label={t('climateTargets.pathway.pick')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        options={options}
      />
    </div>
  )
}
