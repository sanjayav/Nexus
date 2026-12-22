/**
 * Builds that set VITE_DEMO_PASSWORD (dev defaults to the seed password) can
 * sign in as each demo role in one click, to show a workflow from every seat.
 * Production builds without the variable never render this.
 */
export const DEMO_PASSWORD: string = import.meta.env.VITE_DEMO_PASSWORD ?? (import.meta.env.DEV ? 'demo2026' : '')
