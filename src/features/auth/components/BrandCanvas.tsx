import { useEffect, useRef, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { NexusMark } from '../../../ui/NexusLogo'
import './brandCanvas.css'

/** The stage the panel is narrating; `all` is the still composition (reduced motion). */
export type BrandPhase = 0 | 1 | 2 | 'all'

const SOURCES = ['energy', 'water', 'waste', 'workforce', 'suppliers', 'governance'] as const
const HUB = { x: 336, y: 210 }
const sourceY = (i: number) => 45 + i * 66
const wire = (y: number) => `M146 ${y}C236 ${y} 226 ${HUB.y} 304 ${HUB.y}`
const OUT = `M368 ${HUB.y}H440`
/** Hub outline as a path, so a trace can circle it. */
const HUB_RING = 'M318 178h36a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14h-36a14 14 0 0 1-14-14v-36a14 14 0 0 1 14-14z'
const ROWS = [
  { y: 142, w: 140 },
  { y: 154, w: 122 },
  { y: 166, w: 132 },
  { y: 178, w: 92 },
  { y: 268, w: 140 },
  { y: 280, w: 108 },
]
const BARS = [22, 34, 28, 46, 38]
/** Traces leave the sources out of order, so the eye reads a network and not a scan line. */
const PULSE_ORDER = [0, 3, 1, 4, 2, 5]

const vars = (o: Record<string, number>) => o as unknown as CSSProperties

/**
 * BrandCanvas — the animated half of the sign-in page: six kinds of ESG data
 * on the left are wired to the Nexus hub, and one wire leaves it for a report
 * that writes itself. Accent traces travel the wires; a soft light follows
 * the pointer and lights the dot grid under it.
 *
 * All motion is CSS on transform / opacity / stroke offset (brandCanvas.css).
 * The pointer light runs a requestAnimationFrame loop only while it is still
 * catching up, and every animation is paused while the tab is hidden. Under
 * `prefers-reduced-motion` the finished diagram is shown, nothing moves and the
 * light rests on the hub. Decorative: hidden from assistive technology.
 */
export default function BrandCanvas({ phase }: { phase: BrandPhase }) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const follow = useRef<HTMLDivElement>(null)
  const lit = useRef<HTMLDivElement>(null)
  const hub = useRef<SVGGElement>(null)

  useEffect(() => {
    const el = root.current
    const outer = follow.current
    const inner = lit.current
    if (!el || !outer || !inner) return
    const panel = el.parentElement ?? el
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const rest = { x: 0, y: 0 }
    const at = { x: 0, y: 0 }
    const to = { x: 0, y: 0 }
    let frame = 0
    let inside = false

    const paint = () => {
      outer.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`
      inner.style.transform = `translate3d(${-at.x}px, ${-at.y}px, 0)`
    }
    const step = () => {
      at.x += (to.x - at.x) * 0.1
      at.y += (to.y - at.y) * 0.1
      paint()
      frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.4 ? requestAnimationFrame(step) : 0
    }
    const chase = () => {
      if (!frame) frame = requestAnimationFrame(step)
    }
    /** The light's resting place: the centre of the hub. */
    const measure = () => {
      const box = el.getBoundingClientRect()
      const h = hub.current?.getBoundingClientRect()
      rest.x = h ? h.left + h.width / 2 - box.left : box.width / 2
      rest.y = h ? h.top + h.height / 2 - box.top : box.height * 0.4
      if (!inside) {
        to.x = rest.x
        to.y = rest.y
        if (still || (at.x === 0 && at.y === 0)) {
          at.x = rest.x
          at.y = rest.y
          paint()
        } else chase()
      }
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const box = el.getBoundingClientRect()
      inside = true
      to.x = e.clientX - box.left
      to.y = e.clientY - box.top
      chase()
    }
    const onLeave = () => {
      inside = false
      to.x = rest.x
      to.y = rest.y
      chase()
    }
    const onVisibility = () => {
      el.dataset.paused = String(document.hidden)
    }

    measure()
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    resize?.observe(el)
    document.addEventListener('visibilitychange', onVisibility)
    if (!still) {
      panel.addEventListener('pointermove', onMove, { passive: true })
      panel.addEventListener('pointerleave', onLeave, { passive: true })
    }
    return () => {
      if (frame) cancelAnimationFrame(frame)
      resize?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      panel.removeEventListener('pointermove', onMove)
      panel.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div
      ref={root}
      className="bc absolute inset-0 overflow-hidden"
      data-phase={phase}
      data-testid="brand-canvas"
      aria-hidden
    >
      <div ref={follow} className="bc-follow">
        <div className="bc-glow" />
        <div ref={lit} className="bc-lit" />
      </div>

      <div className="absolute inset-x-0 top-0 h-[68%] px-10 pb-4 pt-10 2xl:px-16">
        <svg className="bc-svg" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid meet" focusable="false">
          {SOURCES.map((s, i) => (
            <path key={s} className="bc-wire" d={wire(sourceY(i))} pathLength={1} style={vars({ '--i': i })} />
          ))}
          <path className="bc-wire" d={OUT} pathLength={1} style={vars({ '--i': 7 })} />
          {SOURCES.map((s, i) => (
            <path
              key={s}
              className="bc-pulse"
              d={wire(sourceY(i))}
              pathLength={100}
              style={vars({ '--i': PULSE_ORDER[i] ?? i })}
            />
          ))}
          <path className="bc-pulse" d={OUT} pathLength={100} style={vars({ '--i': 3.4 })} />

          {SOURCES.map((s, i) => {
            const y = sourceY(i)
            return (
              <g key={s} className="bc-source" style={vars({ '--i': i })}>
                <rect className="bc-box" x={28} y={y - 15} width={118} height={30} rx={8} />
                <text x={42} y={y + 4}>
                  {t(`auth.brand.sources.${s}`)}
                </text>
                <circle className="bc-port" cx={132} cy={y} r={2.5} />
              </g>
            )
          })}

          <g ref={hub} className="bc-hub">
            <rect className="bc-box" x={304} y={178} width={64} height={64} rx={14} />
            <path className="bc-hub-ring" d={HUB_RING} pathLength={100} />
            <g transform="translate(322 196)">
              <NexusMark size={28} style={{ color: 'var(--text-primary)' }} />
            </g>
          </g>

          <g className="bc-sheet">
            <rect className="bc-box" x={440} y={76} width={172} height={268} rx={10} />
            <text x={456} y={106}>
              {t('auth.brand.report')}
            </text>
            <line className="bc-rule" x1={456} y1={124} x2={596} y2={124} />
            {ROWS.map((r, i) => (
              <rect
                key={r.y}
                className="bc-row"
                x={456}
                y={r.y}
                width={r.w}
                height={4}
                rx={2}
                style={vars({ '--r': i })}
              />
            ))}
            {BARS.map((h, i) => (
              <rect
                key={i}
                className="bc-bar"
                data-accent={i === 3 ? '' : undefined}
                x={456 + i * 22}
                y={250 - h}
                width={12}
                height={h}
                rx={2}
                style={vars({ '--r': i })}
              />
            ))}
            <line className="bc-rule" x1={456} y1={250.5} x2={596} y2={250.5} />
            <rect className="bc-row" x={456} y={318} width={64} height={4} rx={2} style={vars({ '--r': 6 })} />
            <g className="bc-seal">
              <circle cx={586} cy={320} r={10} />
              <path d="M581.5 320.2l3.2 3.2 5.8-6.4" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  )
}
