/** How the sign-in page signs a user in: work e-mail + password, or mobile + SMS code. */
export type SignInMethod = 'email' | 'phone'

/** The id of the panel a sign-in method tab controls. */
export const methodPanelId = (m: SignInMethod) => `sign-in-panel-${m}`
