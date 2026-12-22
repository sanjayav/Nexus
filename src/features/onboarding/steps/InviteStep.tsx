import { useTranslation } from 'react-i18next'
import { StateBoundary, SkeletonLines } from '../../../ui'
import { useEntities, useInvitations, useInvitationsChanged, useRoles } from '../../../lib/queries'
import StepFrame from '../../../components/StepFrame'
import InviteComposer from '../../../components/InviteComposer'
import InvitationList from '../../../components/InvitationList'
import type { StepProps } from './types'

/** Step 5 — 邀请成员: invite with a role and a unit per person; pending invitations are listed below. */
export default function InviteStep({ state, index, total, onBack, goTo }: StepProps) {
  const { t } = useTranslation()
  const roles = useRoles()
  const entities = useEntities()
  const invites = useInvitations()
  const changed = useInvitationsChanged()
  const done = state.steps.find((s) => s.key === 'invite')?.done
  const queries = [roles, entities, invites]

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.invite.title')}
      description={t('setup.steps.invite.description')}
      onBack={onBack}
      blockedReason={done ? null : t('setup.invite.needOne')}
      primary={{
        label: t('setup.actions.next'),
        onClick: () => goTo('assign'),
        disabled: !done,
        testId: 'setup-invite-next',
      }}
    >
      <StateBoundary
        loading={queries.some((q) => q.isPending)}
        error={queries.find((q) => q.error)?.error}
        onRetry={() => queries.forEach((q) => void q.refetch())}
        skeleton={<SkeletonLines lines={4} />}
      >
        {() =>
          roles.data &&
          entities.data &&
          invites.data && (
            <div className="space-y-8">
              <InviteComposer roles={roles.data} entities={entities.data} onSent={() => void changed()} />
              <section aria-labelledby="setup-invitations">
                <h3 id="setup-invitations" className="type-h3 mb-3 text-[var(--text-primary)]">
                  {t('invite.list.heading')}
                </h3>
                <InvitationList
                  invitations={invites.data.filter((i) => i.kind === 'member')}
                  onChange={() => void changed()}
                />
              </section>
            </div>
          )
        }
      </StateBoundary>
    </StepFrame>
  )
}
