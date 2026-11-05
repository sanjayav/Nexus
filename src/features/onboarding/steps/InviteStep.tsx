import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StateBoundary, SkeletonLines } from '../../../ui'
import { invitations as invitationsApi, roles as rolesApi, type ApiRole, type Invitation } from '../../../lib/api'
import { orgStore, type OrgEntity } from '../../../lib/orgStore'
import StepFrame from '../components/StepFrame'
import InviteComposer from '../components/InviteComposer'
import InvitationList from '../components/InvitationList'
import type { StepProps } from './types'

/** Step 5 — 邀请成员: invite with a role and a unit per person; pending invitations are listed below. */
export default function InviteStep({ state, index, total, onBack, goTo, refresh }: StepProps) {
  const { t } = useTranslation()
  const [data, setData] = useState<{ roles: ApiRole[]; entities: OrgEntity[]; invitations: Invitation[] } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const done = state.steps.find(s => s.key === 'invite')?.done

  const load = useCallback(async () => {
    setError(null)
    try {
      const [roles, entities, invitations] = await Promise.all([rolesApi.list(), orgStore.listEntities(), invitationsApi.list()])
      setData({ roles, entities, invitations })
    } catch (e) { setError(e) }
  }, [])
  useEffect(() => { void load() }, [load])
  const changed = async () => { await load(); await refresh() }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.invite.title')}
      description={t('setup.steps.invite.description')}
      onBack={onBack}
      blockedReason={done ? null : t('setup.invite.needOne')}
      primary={{ label: t('setup.actions.next'), onClick: () => goTo('assign'), disabled: !done, testId: 'setup-invite-next' }}
    >
      <StateBoundary loading={!data && !error} error={error} onRetry={() => void load()} skeleton={<SkeletonLines lines={4} />}>
        {() => data && (
          <div className="space-y-6">
            <InviteComposer roles={data.roles} entities={data.entities} onSent={() => void changed()} />
            <section aria-labelledby="setup-invitations">
              <h3 id="setup-invitations" className="mb-2 text-small font-semibold text-[var(--text-primary)]">{t('invite.list.heading')}</h3>
              <InvitationList invitations={data.invitations.filter(i => i.kind === 'member')} onChange={() => void changed()} />
            </section>
          </div>
        )}
      </StateBoundary>
    </StepFrame>
  )
}
