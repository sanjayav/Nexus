import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { Button, Field, Input, SideSheet, Textarea, notify } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import type { ApiPermission, ApiRole } from '../../../lib/api/users'
import { groupPermissions, useRoleText } from './roleText'
import { useSaveRole } from './queries'

/**
 * Create a custom role or edit one. System roles keep their permissions;
 * only the description can change. Permissions read as plain sentences,
 * grouped by area, with a per-area "all" toggle for power users.
 */
export default function RoleEditorSheet({
  open,
  initial,
  permissions,
  onClose,
}: {
  open: boolean
  initial: ApiRole | null
  permissions: ApiPermission[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { roleName, permLabel, resourceLabel } = useRoleText()
  const save = useSaveRole()
  // Keep the last role while the sheet animates closed.
  const lastInitial = useRef(initial)
  if (open) lastInitial.current = initial
  const role = open ? initial : lastInitial.current
  const isEdit = role !== null
  const isSystem = role?.is_system === true
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [touched, setTouched] = useState(false)
  // Reset when the sheet opens for another role (or for a new one).
  const openFor = open ? (initial?.id ?? 'new') : null
  const [formFor, setFormFor] = useState<string | null>(null)
  if (openFor !== null && openFor !== formFor) {
    setFormFor(openFor)
    setName(initial ? roleName(initial) : '')
    setSlug(initial?.slug ?? '')
    setDescription(initial?.description ?? '')
    setPicked(new Set(initial?.permissions.map((p) => p.id) ?? []))
    setTouched(false)
  }
  if (openFor === null && formFor !== null) setFormFor(null)
  const nameError = touched && !name.trim() ? t('usersRoles.roleEditor.nameRequired') : undefined
  const slugError = touched && !isEdit && !slug.trim() ? t('usersRoles.roleEditor.slugRequired') : undefined

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const n = new Set(prev)
      for (const id of ids) {
        if (on) n.add(id)
        else n.delete(id)
      }
      return n
    })

  async function submit() {
    setTouched(true)
    if (!name.trim() || (!isEdit && !slug.trim())) return
    const form = {
      name: isSystem ? role.name : name.trim(),
      slug: slug.trim(),
      description: description.trim(),
      permissionIds: [...picked],
    }
    try {
      await save.mutateAsync({ id: role?.id, form })
      notify.success(
        isEdit ? t('usersRoles.toast.roleUpdated') : t('usersRoles.toast.roleCreated', { name: form.name }),
      )
      onClose()
    } catch (e) {
      notify.error(t('usersRoles.toast.failed', { message: errorMessage(e) }))
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={save.isPending}
      width={620}
      title={isEdit ? t('usersRoles.roleEditor.editTitle') : t('usersRoles.roleEditor.createTitle')}
      description={isSystem ? t('usersRoles.roleEditor.systemNote') : undefined}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('usersRoles.roleEditor.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={save.isPending}>
            {isEdit ? t('usersRoles.roleEditor.saveChanges') : t('usersRoles.roleEditor.createRole')}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t('usersRoles.roleEditor.displayName')} error={nameError} required>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('usersRoles.roleEditor.displayNamePlaceholder')}
            disabled={isSystem}
          />
        </Field>
        {!isEdit && (
          <Field
            label={t('usersRoles.roleEditor.slug')}
            hint={t('usersRoles.roleEditor.slugHint')}
            error={slugError}
            required
          >
            <Input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, '-'))}
              placeholder={t('usersRoles.roleEditor.slugPlaceholder')}
              spellCheck={false}
            />
          </Field>
        )}
        <Textarea
          label={t('usersRoles.roleEditor.description')}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder={t('usersRoles.roleEditor.descriptionPlaceholder')}
        />
        {!isSystem && (
          <fieldset>
            <legend className="text-small font-medium text-[var(--text-primary)]">
              {t('usersRoles.roleEditor.permissions')}
            </legend>
            <p className="mb-3 flex justify-between gap-3 text-caption text-[var(--text-tertiary)]">
              <span>{t('usersRoles.roleEditor.permissionsHint')}</span>
              <span className="tabular-nums">
                {t('usersRoles.roleEditor.selected', { count: picked.size, total: permissions.length })}
              </span>
            </p>
            <div className="space-y-3">
              {groupPermissions(permissions).map(([resource, perms]) => {
                const ids = perms.map((p) => p.id)
                const all = ids.every((id) => picked.has(id))
                return (
                  <div
                    key={resource}
                    className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)]"
                  >
                    <label className="flex cursor-pointer items-center gap-2.5 bg-[var(--bg-secondary)] px-3.5 py-2">
                      <input
                        type="checkbox"
                        checked={all}
                        onChange={() => toggle(ids, !all)}
                        className="h-4 w-4 accent-[var(--color-brand)]"
                      />
                      <span className="text-small font-medium text-[var(--text-primary)]">
                        {resourceLabel(resource)}
                      </span>
                    </label>
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {perms.map((p) => (
                        <li key={p.id}>
                          <label className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2 hover:bg-[var(--bg-hover)]">
                            <input
                              type="checkbox"
                              checked={picked.has(p.id)}
                              onChange={() => toggle([p.id], !picked.has(p.id))}
                              className="h-4 w-4 accent-[var(--color-brand)]"
                            />
                            <span className="flex-1 text-small text-[var(--text-secondary)]">{permLabel(p)}</span>
                            {picked.has(p.id) && (
                              <Check className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden />
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          </fieldset>
        )}
      </div>
    </SideSheet>
  )
}
