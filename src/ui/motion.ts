import type { Transition, Variants } from 'framer-motion'

/**
 * Nexus motion vocabulary — the single source for every framer-motion value.
 * Mirrors the CSS custom properties in `src/index.css` (`--dur-*`, `--ease-out`).
 *
 * The rules ("Ink & Paper"):
 *   · Three durations: 120 ms hover and colour (`micro`), 180 ms menus,
 *     popovers and small swaps (`fast`), 240 ms sheets, dialogs and list
 *     changes (`base`).
 *   · One curve: ease-out cubic-bezier(.2, .8, .2, 1).
 *   · Opacity, a translate of at most 8 px, and a scale of a few percent:
 *     0.97 on press, 0.96–0.98 → 1 when a floating layer opens. Layers that
 *     hang from a trigger (menus, popovers, tooltips) scale from that trigger
 *     (set `transformOrigin`); dialogs scale from their centre. Nothing
 *     rotates, blurs or bounces, and nothing starts from scale 0. An
 *     indicator that follows the selection (tabs, segmented thumb, nav
 *     marker) slides to its new place; a bar that encodes a value grows once.
 *   · Exits are quicker than entrances.
 *   · What users trigger hundreds of times a day (command palette, keyboard
 *     navigation) gets no motion.
 *
 * Reduced motion: the app is wrapped in <MotionConfig reducedMotion="user">
 * (src/main.tsx), which drops transform/layout animation for users who ask
 * for it while keeping opacity. Path drawing checks `useReducedMotion()`
 * itself and renders its final state.
 */

type Bezier = [number, number, number, number]

export const dur = {
  micro: 0.12,
  fast: 0.18,
  base: 0.24,
  /** Same as `base`: there is no slower step. Kept for call sites. */
  slow: 0.24,
  /** SVG line drawing (sparklines, rings, the seal) — data, not chrome. */
  draw: 0.4,
} as const

const OUT: Bezier = [0.2, 0.8, 0.2, 1]

/** One curve. The other names are kept for call sites and resolve to it. */
export const ease = {
  out: OUT,
  inOut: OUT,
  drawer: OUT,
} as const

/**
 * Named transitions for things that move or resize in place. They were
 * springs; they are now plain eased tweens, so nothing overshoots.
 *   snappy  selection indicators (nav pill, tabs, segmented thumb)
 *   gentle  layout changes: rows reflowing, panels resizing
 *   pop     a one-off confirmation appearing
 */
export const spring = {
  snappy: { duration: dur.fast, ease: OUT },
  gentle: { duration: dur.base, ease: OUT },
  pop: { duration: dur.base, ease: OUT },
} as const satisfies Record<string, Transition>

const STAGGER = 0.03
const STAGGER_CAP = 8

/** Delay for the i-th child of a staggered group, capped. */
export const staggerDelay = (i: number, step = STAGGER) => Math.min(Math.max(i, 0), STAGGER_CAP) * step

/** Default transition handed to <MotionConfig>. */
export const defaultTransition: Transition = { duration: dur.base, ease: ease.out }

/* ── Transitions ─────────────────────────────────────────────────────── */

export const transition = {
  micro: { duration: dur.micro, ease: ease.out },
  fast: { duration: dur.fast, ease: ease.out },
  base: { duration: dur.base, ease: ease.out },
  slow: { duration: dur.slow, ease: ease.out },
  draw: { duration: dur.draw, ease: ease.out },
} as const satisfies Record<string, Transition>

/* ── Page ────────────────────────────────────────────────────────────── */

/** Page body: 4 px rise + fade in 180 ms. No exit (no dead time between routes). */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 4 },
  enter: { opacity: 1, y: 0, transition: transition.fast },
}

/* ── Lists and grids ─────────────────────────────────────────────────── */

const groupVariants = (step = STAGGER, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: step, delayChildren } },
})

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 4 },
  visible: { opacity: 1, y: 0, transition: transition.fast },
}

/**
 * Stagger props for a grid/list container and its children:
 *
 *   <motion.ul {...stagger.container()}>
 *     {rows.map(r => <motion.li key={r.id} {...stagger.item}>…</motion.li>)}
 *   </motion.ul>
 */
export const stagger = {
  container: (step = STAGGER, delayChildren = 0) => ({
    variants: groupVariants(step, delayChildren),
    initial: 'hidden' as const,
    animate: 'visible' as const,
  }),
  item: { variants: itemVariants },
}

/**
 * List-row exit: fades and collapses its height so the rows below close the
 * gap (approve / pass / dismiss). Use on a `motion.li`/`motion.div` inside
 * <AnimatePresence initial={false}> with `layout` on siblings.
 *
 *   <motion.li layout {...listItemMotion} key={row.id}>…</motion.li>
 */
const listItemVariants: Variants = {
  initial: { opacity: 0, height: 0 },
  enter: { opacity: 1, height: 'auto', transition: transition.base },
  exit: {
    opacity: 0,
    height: 0,
    transition: { opacity: transition.micro, height: transition.base },
  },
}

export const listItemMotion = {
  variants: listItemVariants,
  initial: 'initial',
  animate: 'enter',
  exit: 'exit',
  style: { overflow: 'hidden' as const },
}

/** Height reveal for accordions / collapsible groups (inside AnimatePresence). */
const collapseVariants: Variants = {
  collapsed: {
    height: 0,
    opacity: 0,
    transition: { height: transition.base, opacity: transition.micro },
  },
  open: {
    height: 'auto',
    opacity: 1,
    transition: { height: transition.base, opacity: transition.fast },
  },
}

export const collapseMotion = {
  variants: collapseVariants,
  initial: 'collapsed',
  animate: 'open',
  exit: 'collapsed',
  style: { overflow: 'hidden' as const },
}

/* ── Swaps ───────────────────────────────────────────────────────────── */

/** Cross-fade for swapping the selected item (auto-advance after approve). */
export const crossfadeVariants: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: transition.micro },
  exit: { opacity: 0, transition: transition.micro },
}

/** Icon swap inside a button (e.g. "Approve" → check): a fade. */
export const iconSwapVariants: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: transition.fast },
  exit: { opacity: 0, transition: transition.micro },
}

/** Label swap (button "Save" → "Saved"): fade with a 4 px rise. */
export const textSwapVariants: Variants = {
  initial: { opacity: 0, y: 4 },
  enter: { opacity: 1, y: 0, transition: transition.fast },
  exit: { opacity: 0, y: -4, transition: transition.micro },
}

/* ── Overlays ────────────────────────────────────────────────────────── */

/** Scrim behind dialogs and sheets. */
export const overlayVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transition.fast },
  exit: { opacity: 0, transition: transition.fast },
}

/** Centred dialog: fades up from 0.97 with a 6 px rise, 240 ms; leaves in 120 ms. Scales from its centre. */
export const dialogVariants: Variants = {
  hidden: { opacity: 0, y: 6, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: transition.base },
  exit: { opacity: 0, scale: 0.98, transition: transition.micro },
}

/**
 * Side sheet: fades in over 240 ms while it travels the last 8 px from its
 * edge (right or left on desktop, bottom on mobile).
 */
export const sheetVariants = (side: 'right' | 'bottom' | 'left' = 'right'): Variants => {
  const off = side === 'right' ? { x: 8 } : side === 'left' ? { x: -8 } : { y: 8 }
  const on = side === 'bottom' ? { y: 0 } : { x: 0 }
  return {
    hidden: { opacity: 0, ...off },
    visible: { opacity: 1, ...on, transition: transition.base },
    exit: { opacity: 0, ...off, transition: transition.fast },
  }
}

/**
 * Menus and popovers: grow from 0.96 out of their trigger in 180 ms. The
 * caller sets `style.transformOrigin` to the corner nearest the trigger
 * (as `Menu` does), so the layer opens from where it was asked for.
 */
export const popoverVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: transition.fast },
  exit: { opacity: 0, scale: 0.98, transition: transition.micro },
}

/** Tooltips: a 120 ms fade from 0.96, out of the side that faces the trigger. */
export const tooltipVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: transition.micro },
  exit: { opacity: 0, transition: { duration: 0.08 } },
}

/** Full-width app banner (ShellBanner): opens its height below the top bar. */
export const bannerVariants: Variants = {
  hidden: { opacity: 0, height: 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    transition: { height: transition.base, opacity: transition.fast },
  },
  exit: {
    opacity: 0,
    height: 0,
    transition: { height: transition.fast, opacity: transition.micro },
  },
}

/* ── Prop helpers (explicit initial/animate — robust under StrictMode) ── */

/** Fade + 8 px rise. `riseIn(2)` delays by 2 stagger steps. */
export const riseIn = (i = 0) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { ...transition.base, delay: staggerDelay(i) },
})

/** Fade + 4 px rise for a card that appears in place (a revealed secret, a result). */
export const popIn = (i = 0) => ({
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  transition: { ...transition.base, delay: staggerDelay(i) },
})

/** Fill for bars that encode a value — grows once with scaleX (GPU), origin left. */
export const barGrow = (pct: number, delay = 0) => ({
  initial: { scaleX: 0 },
  animate: { scaleX: Math.max(0, Math.min(100, pct)) / 100 },
  transition: { duration: dur.draw, ease: ease.out, delay },
  style: { transformOrigin: '0% 50%' },
})
