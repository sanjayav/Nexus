import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../lib/http/client'
import { useAuth } from '../../lib/session'
import { hasPermission } from '../../lib/rbac'
import { useOrgMarket } from '../../lib/queries'
import { PageHeader, Tooltip, notify } from '../../ui'
import { gateReasonOf, useAiFeature } from '../../components/ai/availability'
import BriefPanel, { type Brief } from './ai/BriefPanel'
import DraftDocument, { type Draft, type Stage } from './ai/DraftDocument'
import { editorPathFor, firstSection, frameworkOrder, type DraftTone } from './ai/catalogue'
import { disabledReasonOf, useAiAvailability, useDraftNarrative, type DisabledReason } from './ai/queries'

/**
 * /reports/ai — draft framework-aligned narrative from approved values.
 * A studio: the brief on the left, the document canvas on the right. Every
 * draft is labelled AI-generated (CAC labelling rules), copies included.
 * When AI is off — by the organisation or the deployment — the page says
 * why, who can turn it on, and where to write by hand meanwhile.
 */
export default function AIReport() {
  const { t } = useTranslation()
  const { permissions } = useAuth()
  const market = useOrgMarket()
  const [serverSaid, setServerSaid] = useState<DisabledReason | null>(null)
  const availability = useAiAvailability(serverSaid)
  const mutation = useDraftNarrative()
  // The read-only public demo and an expired trial are refused by the server whatever the AI switch says.
  const feature = useAiFeature('generate')
  const gate =
    feature.status === 'off' && (feature.reason === 'demo_read_only' || feature.reason === 'trial_expired')
      ? feature.reason
      : null
  const locked = Boolean(availability.disabledReason) || gate !== null
  const docRef = useRef<HTMLElement>(null)

  const showCn = market.cnSse || market.enabled.includes('hkex-esg')
  const frameworks = useMemo(() => frameworkOrder(showCn, market.isCn), [showCn, market.isCn])

  // CN-market organisations start on the SSE guideline until the user picks something.
  const [picked, setPicked] = useState<Brief | null>(null)
  const defaultFramework = market.isCn ? 'cn-sse' : 'gri'
  const brief: Brief = picked ?? {
    framework: defaultFramework,
    section: firstSection(defaultFramework),
    tone: 'formal',
  }
  const update = (patch: Partial<Brief>) => setPicked({ ...brief, ...patch })

  const [draft, setDraft] = useState<Draft | null>(null)

  const generate = () => {
    if (locked) return
    // Stacked layout (below lg): bring the document into view so progress is visible.
    if ('matchMedia' in window && window.matchMedia('(max-width: 1023px)').matches) {
      window.setTimeout(() => docRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 260)
    }
    const req = { ...brief }
    mutation.mutate(req, {
      onSuccess: (res) => {
        setDraft({ ...res, at: Date.now(), ...req })
      },
      onError: (e) => {
        const reason = disabledReasonOf(e)
        if (reason) setServerSaid(reason)
        const refused = gateReasonOf(e)
        if (refused) feature.refuse(refused)
      },
    })
  }

  const clear = () => {
    if (!draft) return
    const prev = draft
    setDraft(null)
    mutation.reset()
    notify.message(t('aiReport.toast.cleared'), { undo: () => setDraft(prev) })
  }

  const failed = mutation.isError && !disabledReasonOf(mutation.error) && !gateReasonOf(mutation.error)
  const stage: Stage = locked
    ? 'disabled'
    : mutation.isPending
      ? 'generating'
      : failed
        ? 'error'
        : draft
          ? 'done'
          : 'idle'
  const heading = stage === 'done' && draft ? draft : brief

  return (
    <>
      <PageHeader
        title={t('aiReport.title')}
        description={t('aiReport.subtitle')}
        meta={
          <Tooltip content={t('aiReport.provider.tooltip')}>
            <span className="nx-pill" data-tone={availability.checking || locked ? 'neutral' : 'brand'} tabIndex={0}>
              <span className="nx-pill-dot" aria-hidden />
              {availability.checking
                ? t('aiReport.provider.checking')
                : locked
                  ? t('aiReport.provider.off')
                  : t('aiReport.provider.on', { provider: availability.providerLabel })}
            </span>
          </Tooltip>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <BriefPanel
          brief={brief}
          frameworks={frameworks}
          onFramework={(id) => update({ framework: id, section: firstSection(id) })}
          onSection={(section) => update({ section })}
          onTone={(tone: DraftTone) => update({ tone })}
          onDraft={generate}
          busy={mutation.isPending}
          locked={locked}
          checking={availability.checking}
          hasDraft={Boolean(draft)}
        />
        <DraftDocument
          ref={docRef}
          stage={stage}
          draft={draft}
          heading={heading}
          disabledReason={availability.disabledReason}
          gate={gate}
          canManage={hasPermission(permissions, 'admin.settings')}
          editorTo={editorPathFor(brief.framework)}
          providerLabel={availability.providerLabel}
          model={availability.model}
          error={failed ? errorMessage(mutation.error) || t('aiReport.errors.generateFailed') : null}
          onRetry={generate}
          onClear={clear}
        />
      </div>
    </>
  )
}
