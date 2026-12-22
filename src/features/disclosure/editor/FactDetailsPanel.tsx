import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Link2, Lock, Plus, Trash2 } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { getFramework } from '../../../lib/frameworks'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import { useAuth } from '../../../lib/session'
import { hasPermission } from '../../../lib/rbac'
import { Badge, Button, Skeleton, StatusPill, Textarea, Tooltip, notify } from '../../../ui'
import { useAddFootnote, useConceptPeers, useFootnotes, useOverrideConcept, useRemoveFootnote } from '../queries'

export interface FactDetailsPanelProps {
  item: NexusQuestionnaireItem
  assignment: QuestionAssignment | null
  reportingYear: number
  /** The framework open in the editor. */
  currentFrameworkId: string
}

/**
 * "Click any number, see the fact": the XBRL concept, dimensions, fiscal
 * period and source value of the selected cell; its XBRL footnotes (add and
 * delete need `data.upload`); and the other frameworks the same concept
 * appears in, with "override locally" (needs `data.approve`) to stop
 * propagation into this value.
 */
export default function FactDetailsPanel({
  item,
  assignment,
  reportingYear,
  currentFrameworkId,
}: FactDetailsPanelProps) {
  const navigate = useNavigate()
  const { permissions } = useAuth()
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const canOverride = hasPermission(permissions, 'data.approve')
  const peersQ = useConceptPeers(item.id)
  const override = useOverrideConcept()
  const peers = (peersQ.data?.mappings ?? []).filter((p) => p.questionnaire_item_id !== item.id)
  const conceptKey = peersQ.data?.concept_key ?? null

  const dimensions = [
    t('disclosureEditor.fact.periodFy', { year: reportingYear }),
    ...(item.scope_split
      ? [t(`disclosureEditor.fact.scope.${item.scope_split}`, { defaultValue: item.scope_split.replace(/_/g, ' ') })]
      : []),
    item.reporting_scope === 'jv' ? t('disclosureEditor.fact.jv') : t('disclosureEditor.fact.group'),
  ]
  const value = assignment?.value
  const valueDisplay =
    value == null || !Number.isFinite(value)
      ? '—'
      : `${f.number(value, { maxFraction: 2 })}${item.unit ? ` ${item.unit}` : ''}`
  const xbrlConcept = `${currentFrameworkId.split('-')[0]}:${item.line_item.replace(/[^a-z0-9]/gi, '')}`

  const runOverride = async () => {
    if (!assignment) return
    try {
      await override.mutateAsync(assignment.id)
    } catch (e) {
      notify.error(t('disclosureEditor.fact.overrideFailed'), { description: errorMessage(e) })
    }
  }

  return (
    <section data-testid="fact-details-panel" className="space-y-5">
      <Block label={t('disclosureEditor.fact.concept')}>
        <p className="text-small font-medium leading-snug text-[var(--text-primary)]">
          {itemLabel(item, i18n.language)}
        </p>
        <p className="mt-1 truncate font-mono text-caption text-[var(--text-tertiary)]" title={xbrlConcept}>
          {xbrlConcept}
        </p>
      </Block>

      <Block label={t('disclosureEditor.fact.dimensions')}>
        <div className="flex flex-wrap gap-1">
          {dimensions.map((d) => (
            <Badge key={d} variant="gray" size="sm">
              {d}
            </Badge>
          ))}
        </div>
      </Block>

      <div className="grid grid-cols-2 gap-4">
        <Block label={t('disclosureEditor.fact.fiscalPeriod')}>
          <p className="font-mono text-caption text-[var(--text-primary)]">
            {reportingYear}-01-01 → {reportingYear}-12-31
          </p>
        </Block>
        <Block label={t('disclosureEditor.fact.sourceValue')}>
          <p className="type-figure text-h3 text-[var(--text-primary)]">{valueDisplay}</p>
        </Block>
      </div>

      <Footnotes assignmentId={assignment?.id ?? null} />

      <Block
        label={
          <span className="inline-flex items-center gap-1">
            <Link2 className="h-3 w-3 text-[var(--color-brand)]" aria-hidden />
            {t('disclosureEditor.fact.otherLocations')}
            {peers.length > 0 && <span className="tabular-nums text-[var(--text-tertiary)]">({peers.length})</span>}
          </span>
        }
        aside={
          conceptKey && (
            <span
              className="max-w-[140px] truncate font-mono text-caption text-[var(--text-tertiary)]"
              title={conceptKey}
            >
              {conceptKey}
            </span>
          )
        }
      >
        {peersQ.isPending ? (
          <div className="space-y-1.5" aria-busy="true">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : peers.length === 0 ? (
          <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.fact.notLinked')}</p>
        ) : (
          <ul className="space-y-1">
            {peers.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/disclosure-editor/${p.framework_id}?cell=${encodeURIComponent(p.questionnaire_item_id)}`)
                  }
                  data-testid={`fact-peer-${p.framework_id}`}
                  className="flex h-9 w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 text-left text-caption transition-colors duration-micro hover:bg-[var(--bg-hover)]"
                >
                  <Badge variant="gray" size="sm">
                    {getFramework(p.framework_id)?.code ?? p.framework_id}
                  </Badge>
                  <span className="flex-shrink-0 font-mono text-[var(--text-tertiary)]">{p.gri_code}</span>
                  <span className="truncate text-[var(--text-primary)]">{itemLabel(p, i18n.language)}</span>
                  <ExternalLink className="ml-auto h-3 w-3 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {assignment &&
          peers.length > 0 &&
          (override.isSuccess ? (
            <StatusPill tone="warning" size="sm" className="mt-2">
              {t('disclosureEditor.fact.overridden')}
            </StatusPill>
          ) : (
            canOverride && (
              <Tooltip content={t('disclosureEditor.fact.overrideTitle')}>
                <Button
                  variant="secondary"
                  size="xs"
                  className="mt-2"
                  loading={override.isPending}
                  onClick={() => void runOverride()}
                  icon={<Lock className="h-3 w-3" aria-hidden />}
                >
                  {t('disclosureEditor.fact.overrideLocally')}
                </Button>
              </Tooltip>
            )
          ))}
      </Block>
    </section>
  )
}

function Block({ label, aside, children }: { label: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-caption font-medium text-[var(--text-tertiary)]">{label}</p>
        {aside}
      </div>
      {children}
    </div>
  )
}

function Footnotes({ assignmentId }: { assignmentId: string | null }) {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const canEdit = hasPermission(permissions, 'data.upload')
  const list = useFootnotes(assignmentId)
  const add = useAddFootnote(assignmentId)
  const remove = useRemoveFootnote(assignmentId)
  const [draft, setDraft] = useState('')
  const rows = list.data ?? []

  const submit = async () => {
    const text = draft.trim()
    if (!text) return
    try {
      await add.mutateAsync(text)
      setDraft('')
    } catch (e) {
      notify.error(t('disclosureEditor.fact.addFailed'), { description: errorMessage(e) })
    }
  }
  const drop = async (id: string) => {
    try {
      await remove.mutateAsync(id)
    } catch (e) {
      notify.error(t('disclosureEditor.fact.deleteFailed'), { description: errorMessage(e) })
    }
  }

  return (
    <Block
      label={t('disclosureEditor.fact.footnotes')}
      aside={
        rows.length > 0 && <span className="text-caption tabular-nums text-[var(--text-tertiary)]">{rows.length}</span>
      }
    >
      {!assignmentId ? (
        <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.fact.footnotesEmpty')}</p>
      ) : list.isPending ? (
        <div className="space-y-1.5" aria-busy="true">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : (
        <div className="space-y-2">
          {rows.length === 0 ? (
            <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.fact.noFootnotes')}</p>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((fn) => (
                <li
                  key={fn.id}
                  className="flex items-start justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2 text-caption leading-relaxed text-[var(--text-primary)]"
                >
                  <span className="flex-1">{fn.footnote_text}</span>
                  {canEdit && (
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={t('disclosureEditor.fact.deleteFootnote')}
                      onClick={() => void drop(fn.id)}
                      icon={<Trash2 className="h-3 w-3" aria-hidden />}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <>
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('disclosureEditor.fact.footnotePlaceholder')}
                aria-label={t('disclosureEditor.fact.footnotePlaceholder')}
                rows={2}
                disabled={add.isPending}
              />
              <Button
                size="xs"
                variant="secondary"
                onClick={() => void submit()}
                loading={add.isPending}
                disabled={!draft.trim()}
                icon={<Plus className="h-3 w-3" aria-hidden />}
              >
                {t('disclosureEditor.fact.applyFootnote')}
              </Button>
            </>
          )}
        </div>
      )}
    </Block>
  )
}
