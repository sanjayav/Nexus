/** How long the drawn tick of a submit button is held before the page moves on. */
const SUCCESS_HOLD_MS = 520

/**
 * Resolves once the success state of an AuthSubmit has been seen: at once for
 * people who asked for reduced motion (nothing is drawn for them to wait for).
 */
export function successHold(): Promise<void> {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve()
  return new Promise((resolve) => window.setTimeout(resolve, SUCCESS_HOLD_MS))
}
