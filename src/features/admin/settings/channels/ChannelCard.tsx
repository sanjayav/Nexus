import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { Button, notify, StatusPill, Tooltip, useConfirm } from '../../../../ui'
import { errorMessage } from '../../../../lib/http/client'
import { dur, ease } from '../../../../ui/motion'
import { Switch } from '../../../../components/settings/primitives'
import type { ImChannelId, OrgWebhook } from '../../api'
import { useRemoveOrgWebhook, useTestOrgWebhook, useToggleOrgWebhook } from '../../queries'
import { ChannelEditor } from './ChannelEditor'
import { ChannelSummary } from './ChannelSummary'

/** One team-chat platform: connect it, or pause, test, edit and remove its robot. */
export function ChannelCard({ channel, row }: { channel: ImChannelId; row: OrgWebhook | null }) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toggle = useToggleOrgWebhook()
  const test = useTestOrgWebhook()
  const remove = useRemoveOrgWebhook()
  const [editing, setEditing] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)
  const name = t(`notifyChannels.channels.${channel}.name`)

  const sendTest = (r: OrgWebhook) => {
    setRequestError(null)
    test.mutate(r, {
      onSuccess: (res) => {
        if (res.ok) notify.success(t('notifyChannels.test.sent', { channel: name }))
      },
      onError: (e) => setRequestError(errorMessage(e)),
    })
  }

  const setEnabled = (r: OrgWebhook, enabled: boolean) =>
    toggle.mutate(
      { row: r, enabled },
      { onError: (e) => notify.error(t('notifyChannels.toggleFailed'), { description: errorMessage(e) }) },
    )

  const onRemove = async (r: OrgWebhook) => {
    const ok = await confirm({
      title: t('notifyChannels.remove.title', { channel: name }),
      description: t('notifyChannels.remove.body'),
      confirmLabel: t('notifyChannels.remove.confirm'),
      tone: 'destructive',
    })
    if (!ok) return
    try {
      await remove.mutateAsync(r)
      setEditing(false)
      notify.success(t('notifyChannels.remove.done', { channel: name }))
    } catch (e) {
      notify.error(t('notifyChannels.remove.failed'), { description: errorMessage(e) })
    }
  }

  return (
    <li className="surface-paper overflow-hidden" data-channel={channel}>
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
        <span
          aria-hidden
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-inverse)] text-body font-semibold text-[var(--sidebar-accent)]"
        >
          {t(`notifyChannels.channels.${channel}.mark`)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-body font-medium text-[var(--text-primary)]">{name}</h3>
            {!row ? (
              <StatusPill tone="neutral">{t('notifyChannels.status.notConnected')}</StatusPill>
            ) : row.enabled ? (
              <StatusPill tone="success" dot>
                {t('notifyChannels.status.on')}
              </StatusPill>
            ) : (
              <StatusPill tone="neutral">{t('notifyChannels.status.paused')}</StatusPill>
            )}
            {row?.label && <span className="truncate text-small text-[var(--text-tertiary)]">· {row.label}</span>}
          </div>
          {row ? (
            <ChannelSummary row={row} testing={test.isPending} requestError={requestError} />
          ) : (
            <p className="mt-1 text-small text-[var(--text-secondary)]">
              {t(`notifyChannels.channels.${channel}.body`)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          {row ? (
            <>
              <Switch
                checked={row.enabled}
                disabled={toggle.isPending}
                onChange={(on) => setEnabled(row, on)}
                label={t('notifyChannels.toggleAria', { channel: name })}
              />
              <div className="flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Send className="h-3.5 w-3.5" />}
                  loading={test.isPending}
                  onClick={() => sendTest(row)}
                >
                  {t('notifyChannels.test.button')}
                </Button>
                <Tooltip content={t('notifyChannels.edit')}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('notifyChannels.edit')}
                    aria-pressed={editing}
                    aria-expanded={editing}
                    className={`w-8 !px-0 ${editing ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''}`}
                    onClick={() => setEditing((v) => !v)}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </Button>
                </Tooltip>
                <Tooltip content={t('notifyChannels.remove.button')}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('notifyChannels.remove.button')}
                    className="w-8 !px-0 hover:!bg-[var(--status-danger-soft)] hover:!text-[var(--status-danger)]"
                    onClick={() => void onRemove(row)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </Tooltip>
              </div>
            </>
          ) : (
            !editing && (
              <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing(true)}>
                {t('notifyChannels.connect')}
              </Button>
            )
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div
            key="editor"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: dur.base, ease: ease.out }, opacity: { duration: dur.fast } }}
            className="overflow-hidden"
          >
            <ChannelEditor
              channel={channel}
              row={row}
              onDone={() => {
                setEditing(false)
                setRequestError(null)
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}
