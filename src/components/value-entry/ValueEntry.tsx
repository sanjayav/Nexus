import { useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Hash, CornerUpLeft, ArrowUpRight, Calculator as CalcIcon, AlertCircle } from 'lucide-react'
import type { OrgEntity, OrgMember } from '../../lib/api/org'
import { localizeUnit } from '../../calculators/labels'
import { useActiveReportingYear } from '../../lib/queries'
import { useFmt } from '../../lib/fmt'
import { truncateHash } from '../../lib/spdTemplate'
import { HistoricalReferencePanel } from './HistoricalReferencePanel'
import { LinkedDataPanel, type PeerMapping } from './LinkedDataPanel'
import CommentThread from '../CommentThread'
import { Button, ButtonLink, SealCheck } from '../../ui'
import { transition } from '../../ui/motion'
import { useValueEntry, type UseValueEntryArgs, type ValueEntryState } from './useValueEntry'
import ModeSwitch from './ModeSwitch'
import PanelBoundary from './PanelBoundary'
import EvidenceBlock from './EvidenceBlock'
import ReferenceStrip from './ReferenceStrip'
import SaveStatus from '../shared/SaveStatus'
import { AiLabel } from '../AiLabel'
import ExplainValue from '../ai/ExplainValue'
import { useDeclareAiSelection } from '../ai/pageSelection'
import { itemLabel } from '../../lib/itemLabel'
import NarrativeAi, { type TextRange } from './NarrativeAi'
import { handoffFor, reviewerFor } from './handoff'
import { NARRATIVE_MIN } from './persist'

export type ValueEntryVariant = 'page' | 'panel' | 'rail'

export interface ValueEntryProps extends UseValueEntryArgs {
  /**
   *   page  — /data/entry/:id, one column: form, sticky action bar, then history + linked data + discussion
   *   panel — My Tasks inline, entry + discussion side by side
   *   rail  — disclosure-editor side rail, one column
   */
  variant?: ValueEntryVariant
  entities?: OrgEntity[]
  members?: OrgMember[]
  /** Link to the full-page version (panel / rail). */
  fullPageHref?: string | null
  onPeerClick?: (peer: PeerMapping) => void
}

/**
 * ValueEntry — the one place a value is entered. Numeric (manual, calculator,
 * connector) and narrative answers, evidence with AI extraction, reviewer
 * note, history and linked data, autosave and submit — identical behaviour in
 * My Tasks, on /data/entry/:id and in the disclosure editor.
 */
export default function ValueEntry({
  variant = 'page',
  entities,
  members,
  fullPageHref,
  onPeerClick,
  reviewerName,
  ...args
}: ValueEntryProps) {
  const reviewer = reviewerName ?? reviewerFor(args.assignment, entities, members)
  const entry = useValueEntry({ ...args, reviewerName: reviewer })
  const rootRef = useRef<HTMLDivElement>(null)
  const { i18n } = useTranslation()
  // The assistant can be asked about "this item" while the form is open.
  useDeclareAiSelection(
    entry.assignment
      ? { kind: 'assignment', id: entry.assignment.id, label: itemLabel(entry.question, i18n.language) }
      : null,
  )

  const focusFirstError = () =>
    requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-entry-error]')
      if (!el) return
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.focus({ preventScroll: true })
    })
  const onSubmit = async () => {
    const ok = await entry.submit()
    if (!ok) focusFirstError()
    // Bring the "with the reviewer" banner into view on long pages.
    else if (variant !== 'panel')
      requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  const form = (
    <div className="space-y-5">
      <StatusBanner entry={entry} entities={entities} members={members} variant={variant} />
      {!entry.narrative && (entry.modes.length > 1 || (fullPageHref && variant === 'panel')) && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <ModeSwitch modes={entry.modes} value={entry.mode} onChange={entry.setMode} disabled={entry.locked} />
          {fullPageHref && variant === 'panel' && (
            <span className="ml-auto">
              <FullPageLink href={fullPageHref} />
            </span>
          )}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={entry.narrative ? 'narrative' : entry.mode}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={transition.fast}
        >
          {entry.narrative ? (
            <NarrativeField entry={entry} onSubmitShortcut={onSubmit} />
          ) : entry.mode === 'Calculator' ? (
            <CalculatorFields entry={entry} />
          ) : (
            <NumericField entry={entry} onSubmitShortcut={onSubmit} />
          )}
        </motion.div>
      </AnimatePresence>
      {!entry.narrative && (
        <ReferenceStrip
          questionId={entry.question.id}
          entityId={entry.assignment?.entityId}
          unit={entry.question.unit}
          current={entry.effectiveValue}
          onUse={(v) => {
            entry.setMode('Manual')
            entry.setValue(String(v))
          }}
          disabled={entry.locked}
          columns={variant === 'rail' ? 2 : 4}
        />
      )}
      {!entry.narrative && entry.assignment && entry.assignment.value != null && (
        <ExplainValue assignmentId={entry.assignment.id} />
      )}
      <EvidenceBlock entry={entry} compact={variant === 'rail'} />
      <CommentField entry={entry} />
    </div>
  )

  const actions = (
    <ActionBar entry={entry} variant={variant} onSubmit={onSubmit} entities={entities} members={members} />
  )

  if (variant === 'rail') {
    return (
      <div ref={rootRef} className="flex flex-col min-h-0">
        <div className="px-5 pb-5">{form}</div>
        <div className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] px-5 py-3">
          {actions}
        </div>
        {fullPageHref && (
          <div className="px-5 py-3">
            <FullPageLink href={fullPageHref} />
          </div>
        )}
      </div>
    )
  }

  if (variant === 'panel') {
    return (
      <div ref={rootRef} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 mt-3">
        <div className="min-w-0 space-y-5">
          {form}
          <div className="pt-4 border-t border-[var(--border-subtle)]">{actions}</div>
        </div>
        {entry.assignment && (
          <aside
            className="min-w-0 lg:border-l lg:border-[var(--border-subtle)] lg:pl-6"
            aria-label={args.question.gri_code}
          >
            <CommentThread assignmentId={entry.assignment.id} />
          </aside>
        )}
      </div>
    )
  }

  // page
  return (
    <div ref={rootRef} className="min-w-0">
      {form}
      <div className="sticky bottom-0 z-10 mt-8 border-t border-[var(--border-default)] bg-[var(--bg-panel)] py-3">
        {actions}
      </div>
      <aside className="mt-10 min-w-0 space-y-6">
        <PanelBoundary>
          <div className="surface-paper overflow-hidden">
            <HistoricalReferencePanel
              questionnaire_item_id={args.question.id}
              entity_id={args.assignment?.entityId}
              currentValue={entry.effectiveValue}
            />
          </div>
        </PanelBoundary>
        <PanelBoundary>
          <LinkedDataPanel questionnaireItemId={args.question.id} onPeerClick={onPeerClick} />
        </PanelBoundary>
        {entry.assignment && <CommentThread assignmentId={entry.assignment.id} />}
      </aside>
    </div>
  )
}

/* ── Pieces ────────────────────────────────────────────────────────────── */

function FullPageLink({ href }: { href: string }) {
  const { t } = useTranslation()
  return (
    <Link
      to={href}
      className="inline-flex items-center gap-1 h-8 text-caption font-medium text-[var(--color-accent)] hover:underline underline-offset-2"
    >
      {t('entry.openFullPage')} <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
    </Link>
  )
}

function StatusBanner({
  entry,
  entities,
  members,
  variant,
}: {
  entry: ValueEntryState
  entities?: OrgEntity[]
  members?: OrgMember[]
  variant: ValueEntryVariant
}) {
  const { t } = useTranslation()
  if (entry.unassigned) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-control bg-[var(--bg-secondary)] px-3.5 py-2.5">
        <CornerUpLeft className="w-4 h-4 mt-0.5 text-[var(--text-tertiary)] flex-shrink-0" aria-hidden />
        <div className="min-w-0">
          <div className="text-small font-medium text-[var(--text-primary)]">{t('entry.banner.unassigned')}</div>
          <p className="text-caption text-[var(--text-secondary)]">{t('entry.banner.unassignedBody')}</p>
        </div>
      </div>
    )
  }
  if (entry.status === 'rejected') {
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-danger-line)] bg-[var(--status-danger-soft)] px-3.5 py-2.5"
      >
        <CornerUpLeft className="w-4 h-4 mt-0.5 text-[var(--status-danger)] flex-shrink-0" aria-hidden />
        <div className="min-w-0">
          <div className="text-small font-semibold text-[var(--text-primary)]">{t('entry.banner.sentBack')}</div>
          {entry.assignment?.comment ? (
            <p className="text-caption text-[var(--text-secondary)] break-words" data-testid="return-note">
              {t('entry.banner.sentBackNote', { note: entry.assignment.comment })}
            </p>
          ) : (
            <p className="text-caption text-[var(--text-secondary)]">{t('entry.banner.sentBackBody')}</p>
          )}
        </div>
      </div>
    )
  }
  if (!entry.locked || !entry.assignment) return null
  if (entry.status !== 'submitted' && entry.status !== 'reviewed' && entry.status !== 'approved') return null
  const base = handoffFor(entry.status, entry.assignment.entityId, entities, members)
  const h =
    base.stage === 'review'
      ? { ...base, name: reviewerFor(entry.assignment, entities, members) ?? base.name }
      : base.stage === 'approval'
        ? { ...base, name: entry.assignment.approverName ?? base.name }
        : base
  const title =
    h.stage === 'review'
      ? h.name
        ? t('entry.banner.withReviewer', { name: h.name })
        : t('entry.banner.withReviewerGeneric')
      : h.stage === 'approval'
        ? h.name
          ? t('entry.banner.withApprover', { name: h.name })
          : t('entry.banner.withApproverGeneric')
        : t('entry.banner.approved')
  return (
    <motion.div
      role="status"
      initial={entry.justSubmitted ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={transition.base}
      className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--status-success-line)] bg-[var(--status-success-soft)] px-3.5 py-2.5"
    >
      <SealCheck size={variant === 'rail' ? 22 : 26} ripple={entry.justSubmitted} />
      <div className="min-w-0">
        <div className="text-small font-semibold text-[var(--text-primary)]">{title}</div>
        <p className="text-caption text-[var(--text-secondary)]">
          {h.stage === 'approved' ? t('entry.banner.lockedApproved') : t('entry.banner.locked')}
        </p>
      </div>
    </motion.div>
  )
}

function NumericField({ entry, onSubmitShortcut }: { entry: ValueEntryState; onSubmitShortcut: () => void }) {
  const { t } = useTranslation()
  const f = useFmt()
  const id = useId()
  const year = useActiveReportingYear()
  const fy = year.kind === 'ready' ? year.year.year : null
  const err = entry.valueError
  const unit = entry.question.unit ? f.unit(localizeUnit(t, entry.question.unit)) : null
  return (
    <div>
      <label htmlFor={id} className="block text-small font-medium text-[var(--text-primary)] mb-1.5">
        {fy ? t('entry.value.labelYear', { year: fy }) : t('entry.value.label')}
      </label>
      <div
        className={`flex max-w-[360px] items-stretch rounded-control border bg-[var(--bg-primary)] transition-shadow focus-within:ring-2 ${
          err
            ? 'border-[var(--status-danger)] focus-within:ring-[var(--status-danger)]/20'
            : 'border-[var(--border-default)] focus-within:border-[var(--border-focus)] focus-within:ring-[var(--color-accent-line)]'
        } ${entry.locked ? 'bg-[var(--bg-secondary)]' : ''}`}
      >
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={entry.value}
          onChange={(e) => entry.setValue(e.target.value)}
          onBlur={entry.flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              onSubmitShortcut()
            } else if (e.key === 'Enter') {
              e.preventDefault()
              entry.flush()
            }
          }}
          readOnly={entry.locked}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : `${id}-hint`}
          placeholder={t('entry.value.placeholder')}
          className="flex-1 min-w-0 h-10 px-3 bg-transparent outline-none type-figure text-h2 text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-quaternary)] placeholder:font-normal placeholder:text-small read-only:cursor-default"
        />
        {unit && (
          <span className="px-3 flex items-center border-l border-[var(--border-subtle)] text-small text-[var(--text-secondary)] whitespace-nowrap">
            {unit}
          </span>
        )}
      </div>
      <div className="mt-1.5 min-h-[20px] flex items-center gap-2 flex-wrap">
        {err ? (
          <p
            id={`${id}-err`}
            role="alert"
            className="text-caption text-[var(--status-danger)] inline-flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5" aria-hidden />
            {err === 'required' ? t('entry.value.required') : t('entry.value.invalid')}
          </p>
        ) : (
          <p id={`${id}-hint`} className="text-caption text-[var(--text-tertiary)]">
            {entry.effectiveValue != null
              ? t('entry.value.reads', { value: f.exact(entry.effectiveValue, entry.question.unit) })
              : t('entry.value.hint')}
          </p>
        )}
        {entry.aiSource && <AiLabel meta={entry.aiSource} />}
        {entry.status === 'approved' && entry.assignment?.approvalHash && (
          <span
            className="inline-flex items-center gap-1 text-caption text-[var(--text-tertiary)] font-mono"
            title={entry.assignment.approvalHash}
          >
            <Hash className="w-3 h-3" aria-hidden />
            {truncateHash(entry.assignment.approvalHash.replace(/^sha256:/, ''), 8, 6)}
          </span>
        )}
      </div>
    </div>
  )
}

function CalculatorFields({ entry }: { entry: ValueEntryState }) {
  const { t } = useTranslation()
  const f = useFmt()
  const calc = entry.calculator
  if (!calc) return null
  return (
    <div className="space-y-3">
      <div>
        <div className="text-small font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
          <CalcIcon className="w-3.5 h-3.5 text-[var(--text-tertiary)]" aria-hidden />
          {calc.title}
        </div>
        <p className="text-caption text-[var(--text-secondary)] mt-0.5">{calc.description}</p>
      </div>
      <div className={`grid gap-3 grid-cols-1 ${calc.inputs.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {calc.inputs.map((input) => {
          const v = entry.calcValues[input.key] ?? ''
          const opt = input.options?.find((o) => o.value === v)
          return (
            <label key={input.key} className="block min-w-0">
              <span className="block text-caption font-medium text-[var(--text-secondary)] mb-1">
                {input.label}
                {input.unit && <span className="text-[var(--text-tertiary)]"> ({localizeUnit(t, input.unit)})</span>}
              </span>
              {input.options ? (
                <select
                  value={v}
                  disabled={entry.locked}
                  onChange={(e) => entry.setCalcValue(input.key, e.target.value)}
                  onBlur={entry.flush}
                  className="w-full h-8 px-2.5 rounded-control border border-[var(--border-default)] bg-[var(--bg-primary)] text-small focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none disabled:bg-[var(--bg-secondary)]"
                >
                  <option value="">{t('entry.calc.select')}</option>
                  {input.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  inputMode="decimal"
                  value={v}
                  readOnly={entry.locked}
                  onChange={(e) => entry.setCalcValue(input.key, e.target.value)}
                  onBlur={entry.flush}
                  placeholder={input.placeholder}
                  className="w-full h-8 px-2.5 rounded-control border border-[var(--border-default)] bg-[var(--bg-primary)] text-small tabular-nums focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none read-only:bg-[var(--bg-secondary)]"
                />
              )}
              {input.hint && <span className="block text-caption text-[var(--text-tertiary)] mt-1">{input.hint}</span>}
              {opt?.note && <span className="block text-caption text-[var(--text-secondary)] mt-1">{opt.note}</span>}
            </label>
          )
        })}
      </div>
      <div className="flex items-baseline justify-between gap-3 border-y border-[var(--border-subtle)] py-2.5">
        <span className="text-small text-[var(--text-secondary)]">{t('entry.calc.result')}</span>
        <span className="type-figure text-h2 text-[var(--text-primary)]">
          {entry.calcResult != null ? f.exact(entry.calcResult) : '—'}
          {entry.question.unit && (
            <span className="figure-minor ml-1">
              {f.unit(calc.outputUnitHint ?? localizeUnit(t, entry.question.unit))}
            </span>
          )}
        </span>
      </div>
      {entry.valueError === 'required' && (
        <p role="alert" data-entry-error="" tabIndex={-1} className="text-caption text-[var(--status-danger)]">
          {t('entry.calc.incomplete')}
        </p>
      )}
      {calc.footnotes && calc.footnotes.length > 0 && (
        <p className="text-caption text-[var(--text-tertiary)]">
          {t('entry.calc.methodology', { notes: calc.footnotes.join(t('entry.listSep')) })}
        </p>
      )}
    </div>
  )
}

function NarrativeField({ entry, onSubmitShortcut }: { entry: ValueEntryState; onSubmitShortcut: () => void }) {
  const { t } = useTranslation()
  const id = useId()
  const n = entry.body.trim().length
  const short = n < NARRATIVE_MIN
  const err = entry.bodyError
  // What is selected in the answer: the AI menu reworks it (or the whole answer when nothing is selected).
  const [selection, setSelection] = useState<TextRange | null>(null)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <label htmlFor={id} className="text-small font-medium text-[var(--text-primary)]">
          {t('entry.narrative.label')}
        </label>
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('entry.narrative.count', { count: n, min: NARRATIVE_MIN })}
        </span>
      </div>
      <p className="text-caption text-[var(--text-secondary)] mb-2">{t('entry.narrative.intro')}</p>
      <NarrativeAi entry={entry} selection={selection}>
        <textarea
          id={id}
          value={entry.body}
          onChange={(e) => entry.setBody(e.target.value)}
          onSelect={(e) => setSelection({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}
          onBlur={entry.flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              onSubmitShortcut()
            }
          }}
          readOnly={entry.locked}
          rows={10}
          aria-invalid={err ? true : undefined}
          aria-describedby={`${id}-help`}
          placeholder={t('entry.narrative.placeholder')}
          className={`prose-measure w-full px-3.5 py-3 rounded-control border bg-[var(--bg-primary)] font-serif outline-none resize-y min-h-[200px] focus:ring-2 read-only:bg-[var(--bg-secondary)] ${
            err
              ? 'border-[var(--status-danger)] focus:ring-[var(--status-danger)]/20'
              : 'border-[var(--border-default)] focus:border-[var(--border-focus)] focus:ring-[var(--color-accent-line)]'
          }`}
        />
      </NarrativeAi>
      <p
        id={`${id}-help`}
        role={err ? 'alert' : undefined}
        className={`mt-1.5 text-caption ${err ? 'text-[var(--status-danger)]' : 'text-[var(--text-tertiary)]'}`}
      >
        {short && !entry.locked
          ? t('entry.narrative.moreNeeded', { count: NARRATIVE_MIN - n })
          : t('entry.narrative.ready')}
      </p>
    </div>
  )
}

function CommentField({ entry }: { entry: ValueEntryState }) {
  const { t } = useTranslation()
  const id = useId()
  if (entry.locked && !entry.comment) return null
  return (
    <div>
      <label htmlFor={id} className="block text-small font-medium text-[var(--text-primary)] mb-1.5">
        {t('entry.comment.label')}{' '}
        <span className="font-normal text-[var(--text-tertiary)]">{t('entry.comment.optional')}</span>
      </label>
      <textarea
        id={id}
        value={entry.comment}
        onChange={(e) => entry.setComment(e.target.value)}
        onBlur={entry.flush}
        readOnly={entry.locked}
        rows={2}
        maxLength={500}
        placeholder={t('entry.comment.placeholder')}
        className="w-full px-3 py-2 rounded-control border border-[var(--border-default)] bg-[var(--bg-primary)] text-small outline-none resize-y focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--color-accent-line)] read-only:bg-[var(--bg-secondary)]"
      />
    </div>
  )
}

function ActionBar({
  entry,
  variant,
  onSubmit,
}: {
  entry: ValueEntryState
  variant: ValueEntryVariant
  onSubmit: () => void
  entities?: OrgEntity[]
  members?: OrgMember[]
}) {
  const { t } = useTranslation()
  const blockedHint =
    !entry.locked && entry.needsEvidence && !entry.hasEvidence ? t('entry.submit.needsEvidence') : null
  return (
    <div className={`flex items-center gap-3 flex-wrap ${variant === 'rail' ? 'justify-between' : 'justify-between'}`}>
      <div className="min-w-0 flex items-center gap-3">
        <SaveStatus
          state={entry.saveState}
          savedAt={entry.savedAt}
          error={entry.saveError}
          onRetry={() => void entry.save('manual')}
        />
        {blockedHint && variant !== 'rail' && (
          <span className="hidden md:inline text-caption text-[var(--text-tertiary)] truncate">{blockedHint}</span>
        )}
      </div>
      {!entry.locked ? (
        <div className={`flex items-center gap-2 ${variant === 'rail' ? 'w-full' : ''}`}>
          {!entry.autosave && (
            <Button
              variant="secondary"
              onClick={() => void entry.save('manual')}
              disabled={entry.saveState === 'saving'}
              className={variant === 'rail' ? 'flex-1' : ''}
            >
              {t('entry.actions.saveDraft')}
            </Button>
          )}
          <Button
            onClick={onSubmit}
            loading={entry.submitting}
            className={`whitespace-nowrap ${variant === 'rail' ? 'flex-1' : ''}`}
          >
            {entry.submitting ? t('entry.actions.submitting') : t('entry.actions.submit')}
          </Button>
        </div>
      ) : variant === 'page' && entry.status === 'submitted' ? (
        <ButtonLink to="/workflow/review" variant="ghost">
          {t('entry.actions.viewQueue')} <ArrowUpRight className="h-4 w-4" aria-hidden />
        </ButtonLink>
      ) : null}
    </div>
  )
}
