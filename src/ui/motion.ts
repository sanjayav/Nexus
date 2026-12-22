import type { Transition, Variants } from 'framer-motion'

/**
 * Nexus motion vocabulary — the single source for every framer-motion value.
 *
 * Mirrors the CSS custom properties in `src/index.css` (`--dur-*`, `--ease-*`)
 * so CSS transitions and framer animations share one rhythm.
 *
 *   dur      seconds. micro (press, hover colour) · fast (menus, tooltips,
 *            small swaps) · base (panels, list changes, page enter) · slow
 *            (hero moments) · draw (SVG path drawing).
 *   ease     `out` — strong decelerate, the default for anything entering ·
 *            `inOut` — for things that move on screen and settle ·
 *            `drawer` — iOS-like sheet curve.
 *   spring   `snappy` indicators (nav pill, tabs, segmented thumb) ·
 *            `gentle` cards, sheets, dialogs · `soft` layout/height changes ·
 *            `ticker` number rolls · `pop` one-off celebrations (subtle bounce).
 *   stagger  30–40 ms between siblings, capped at 8 children so long lists
 *            never feel slow (child 9+ animates with child 8).
 *
 * Frequency rule: what users trigger hundreds of times a day (command palette,
 * keyboard navigation, tab switches by key) gets no or near-zero motion.
 *
 * Reduced motion: the app is wrapped in <MotionConfig reducedMotion="user">
 * (src/main.tsx), which drops transform/layout animation for users who ask
 * for it while keeping opacity. Path drawing and number rolls check
 * `useReducedMotion()` themselves and render their final state.
 */

export type Bezier = [number, number, number, number]

export const dur = {
  micro: 0.12,
  fast: 0.18,
  base: 0.24,
  slow: 0.4,
  draw: 0.6,
} as const

export const ease = {
  out: [0.23, 1, 0.32, 1] as Bezier,
  inOut: [0.77, 0, 0.175, 1] as Bezier,
  drawer: [0.32, 0.72, 0, 1] as Bezier,
  /** Legacy expo curve (kept so older call-sites read the same). */
  outExpo: [0.16, 1, 0.3, 1] as Bezier,
} as const

export const spring = {
  snappy: { type: 'spring', stiffness: 520, damping: 40, mass: 1 },
  gentle: { type: 'spring', stiffness: 340, damping: 34, mass: 1 },
  soft: { type: 'spring', stiffness: 260, damping: 32, mass: 1 },
  ticker: { type: 'spring', stiffness: 90, damping: 22, mass: 1 },
  pop: { type: 'spring', duration: 0.45, bounce: 0.22 },
} as const satisfies Record<string, Transition>

export const STAGGER = 0.03
export const STAGGER_CAP = 8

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

/** Page body: 6 px rise + fade in 220 ms. No exit (no dead time between routes). */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  enter: { opacity: 1, y: 0, transition: { duration: 0.22, ease: ease.out } },
}

/* ── Lists and grids ─────────────────────────────────────────────────── */

/** Parent that staggers its children (pair with `itemVariants`). */
export const groupVariants = (step = STAGGER, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: step, delayChildren } },
})

/** Child of a staggered group: fade + small rise. */
export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: transition.base },
}

/**
 * Stagger props for a grid/list container and its children:
 *
 *   <motion.ul {...stagger.container()}>
 *     {rows.map(r => <motion.li key={r.id} {...stagger.item}>…</motion.li>)}
 *   </motion.ul>
 */
export const stagger = {
  container: (step = 0.04, delayChildren = 0.02) => ({
    variants: groupVariants(step, delayChildren),
    initial: 'hidden' as const,
    animate: 'visible' as const,
  }),
  item: { variants: itemVariants },
}

/**
 * List-row exit: collapses height and nudges right so the row visibly leaves
 * the queue (approve / pass / dismiss). Use on a `motion.li`/`motion.div`
 * inside <AnimatePresence initial={false}> with `layout` on siblings.
 *
 *   <motion.li layout {...listItemMotion} key={row.id}>…</motion.li>
 */
export const listItemVariants: Variants = {
  initial: { opacity: 0, height: 0 },
  enter: { opacity: 1, height: 'auto', transition: { duration: dur.base, ease: ease.out } },
  exit: {
    opacity: 0,
    height: 0,
    x: 24,
    transition: {
      x: { duration: dur.base, ease: ease.out },
      opacity: { duration: dur.fast, ease: ease.out },
      height: { duration: dur.base, ease: ease.inOut, delay: 0.06 },
    },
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
export const collapseVariants: Variants = {
  collapsed: {
    height: 0,
    opacity: 0,
    transition: { height: { duration: dur.base, ease: ease.inOut }, opacity: { duration: dur.micro } },
  },
  open: {
    height: 'auto',
    opacity: 1,
    transition: { height: { duration: dur.base, ease: ease.inOut }, opacity: { duration: dur.fast, delay: 0.04 } },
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
  enter: { opacity: 1, transition: { duration: dur.micro, ease: ease.out } },
  exit: { opacity: 0, transition: { duration: dur.micro, ease: ease.out } },
}

/** Icon swap inside a button (e.g. "Approve" → check). */
export const iconSwapVariants: Variants = {
  initial: { opacity: 0, scale: 0.6, rotate: -20 },
  enter: { opacity: 1, scale: 1, rotate: 0, transition: { duration: dur.fast, ease: ease.out } },
  exit: { opacity: 0, scale: 0.6, transition: { duration: dur.micro, ease: ease.out } },
}

/** Label swap with a 2 px blur bridge (button "Save" → "Saved"). */
export const textSwapVariants: Variants = {
  initial: { opacity: 0, y: 4, filter: 'blur(2px)' },
  enter: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: dur.fast, ease: ease.out } },
  exit: { opacity: 0, y: -4, filter: 'blur(2px)', transition: { duration: dur.micro, ease: ease.out } },
}

/* ── Overlays ────────────────────────────────────────────────────────── */

/** Scrim behind dialogs and sheets. */
export const overlayVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: dur.fast, ease: ease.out } },
  exit: { opacity: 0, transition: { duration: dur.fast, ease: ease.out } },
}

/** Centred dialog: scale from 0.96 + fade (modals keep a centred origin). */
export const dialogVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: spring.gentle },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: { duration: dur.fast, ease: ease.out } },
}

/** Side sheet from the right (desktop) or bottom (mobile). */
export const sheetVariants = (side: 'right' | 'bottom' | 'left' = 'right'): Variants => {
  const off = side === 'right' ? { x: '100%' } : side === 'left' ? { x: '-100%' } : { y: '100%' }
  const on = side === 'bottom' ? { y: 0 } : { x: 0 }
  return {
    hidden: off,
    visible: { ...on, transition: { duration: 0.32, ease: ease.drawer } },
    exit: { ...off, transition: { duration: 0.22, ease: ease.drawer } },
  }
}

/** Menus and popovers: scale from their trigger (set transformOrigin). */
export const popoverVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: -4 },
  visible: { opacity: 1, scale: 1, y: 0, transition: { duration: dur.fast, ease: ease.out } },
  exit: { opacity: 0, scale: 0.98, transition: { duration: dur.micro, ease: ease.out } },
}

/** Tooltips: quick and small. */
export const tooltipVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.125, ease: ease.out } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
}

/** Scale-in for popovers, sheets and seals (legacy name, = dialog). */
export const popVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 6 },
  visible: { opacity: 1, scale: 1, y: 0, transition: spring.gentle },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: transition.fast },
}

/** Full-width app banner (ShellBanner): slides down from the top edge. */
export const bannerVariants: Variants = {
  hidden: { opacity: 0, height: 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    transition: { height: { duration: dur.base, ease: ease.out }, opacity: { duration: dur.fast, delay: 0.05 } },
  },
  exit: {
    opacity: 0,
    height: 0,
    transition: { height: { duration: dur.fast, ease: ease.inOut }, opacity: { duration: dur.micro } },
  },
}

/* ── Prop helpers (explicit initial/animate — robust under StrictMode) ── */

/** Fade + rise. `riseIn(2)` delays by 2 stagger steps. */
export const riseIn = (i = 0) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { ...spring.gentle, delay: staggerDelay(i, 0.04) },
})

/** Fade + rise, duration-based. */
export const fadeUp = (i = 0, distance = 6) => ({
  initial: { opacity: 0, y: distance },
  animate: { opacity: 1, y: 0 },
  transition: { duration: dur.base, ease: ease.out, delay: staggerDelay(i, 0.04) },
})

/** Scale + fade, for cards. */
export const popIn = (i = 0) => ({
  initial: { opacity: 0, scale: 0.97, y: 6 },
  animate: { opacity: 1, scale: 1, y: 0 },
  transition: { ...spring.gentle, delay: staggerDelay(i, 0.04) },
})

/** Slide in from the left, for feed rows. */
export const slideInLeft = (i = 0) => ({
  initial: { opacity: 0, x: -8 },
  animate: { opacity: 1, x: 0 },
  transition: { ...spring.gentle, delay: staggerDelay(i) },
})

/** Fill for progress bars — animates scaleX (GPU), origin left. */
export const barGrow = (pct: number, delay = 0) => ({
  initial: { scaleX: 0 },
  animate: { scaleX: Math.max(0, Math.min(100, pct)) / 100 },
  transition: { duration: 0.7, ease: ease.out, delay },
  style: { transformOrigin: '0% 50%' },
})

/** Width fill for progress bars (legacy — prefer `barGrow`). */
export const barFill = (pct: number, delay = 0) => ({
  initial: { width: '0%' },
  animate: { width: `${pct}%` },
  transition: { duration: 0.8, ease: ease.out, delay },
})

/** Hover lift for interactive cards (1 px, not a bounce). */
export const liftOnHover = {
  whileHover: { y: -1, transition: { duration: dur.fast, ease: ease.out } },
  whileTap: { y: 0, scale: 0.99 },
}

/** Tactile press for custom pressables (Button already does this in CSS). */
export const pressable = {
  whileTap: { scale: 0.97 },
  transition: { duration: 0.16, ease: ease.out },
}

/** SVG path draw-in (pair with `useReducedMotion` to skip). */
export const drawPath = (i = 0, duration: number = dur.draw + 0.2) => ({
  initial: { pathLength: 0, opacity: 0 },
  animate: { pathLength: 1, opacity: 1 },
  transition: {
    pathLength: { duration, ease: ease.out, delay: staggerDelay(i, 0.06) },
    opacity: { duration: dur.micro, delay: staggerDelay(i, 0.06) },
  },
})
