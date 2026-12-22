import { PASSWORD_RULES } from '../../../shared/signup'

export type PasswordRule = 'min' | 'max'

/** The server's password policy (shared/signup.ts PASSWORD_RULES), checked live on every new-password field. */
export function passwordChecks(password: string): Array<{ id: PasswordRule; ok: boolean }> {
  return [
    { id: 'min', ok: password.length >= PASSWORD_RULES.min },
    { id: 'max', ok: password.length <= PASSWORD_RULES.max },
  ]
}

export function passwordOk(password: string): boolean {
  return passwordChecks(password).every((c) => c.ok)
}
