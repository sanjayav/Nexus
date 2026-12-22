import { useTranslation } from 'react-i18next'

/** Workflow role slug → localised name ("Unassigned" when empty). */
export function useRoleLabel() {
  const { t } = useTranslation()
  return (role: string | null) =>
    role
      ? t(`dataStandard.roles.${role}`, { defaultValue: role.replace(/_/g, ' ') })
      : t('dataStandard.chain.unassigned')
}
