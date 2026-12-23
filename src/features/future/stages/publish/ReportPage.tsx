import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { localeFor, useFmt } from '../../../../lib/fmt'
import { tidyZhSpacing } from '../../../../i18n/zhSpacing'
import {
  EMISSIONS_TOTAL,
  EMISSIONS_TREND,
  GLANCE_KPIS,
  INDEX_ROWS,
  KPIS,
  VIEW_PAGE,
  changePct,
  emissionsChangePct,
  solarSharePct,
  type DocLanguage,
  type FrameworkId,
  type ReportView,
} from '../../mock'

/** Position in the typesetting order: pieces of a page settle in one after another. */
const at = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties

export interface ReportPageProps {
  view: ReportView
  /** The language of the report, which is not necessarily the language of the interface. */
  lang: DocLanguage
  year: number
  frameworks: readonly FrameworkId[]
  /** Disclosures required across the chosen frameworks. */
  disclosures: number
  /** The agent is setting this page right now: its pieces settle in. Otherwise it is shown finished. */
  assemble: boolean
}

/**
 * One page of the sample report, typeset in the report's own language.
 * Presentational: every figure comes from the sample set in ../../mock and
 * every word from `future.document.<language>`.
 */
export default function ReportPage({ view, lang, year, frameworks, disclosures, assemble }: ReportPageProps) {
  const { t } = useTranslation()
  const f = useFmt()
  const locale = localeFor(lang)
  const whole = (n: number) => f.number(Math.round(n), { precision: 0, locale })
  const one = (n: number) => f.number(Math.abs(n), { precision: 1, locale })
  const kpi = (id: string) => KPIS.find((k) => k.id === id)

  const doc = (key: string, vars: Record<string, unknown> = {}) => {
    const text = t(`future.document.${lang}.${key}`, { ...vars, postProcess: [] })
    return lang === 'zh' ? tidyZhSpacing(text) : text
  }
  const names = frameworks.map((id) => doc(`frameworks.${id}`))
  const basisList =
    lang === 'zh'
      ? names.join('、')
      : names.length > 1
        ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
        : (names[0] ?? '')
  const vars = {
    year,
    prev: year - 1,
    total: whole(EMISSIONS_TOTAL),
    pct: one(emissionsChangePct),
    scope1: whole(kpi('scope1')?.current ?? 0),
    scope2: whole(kpi('scope2')?.current ?? 0),
    solarPct: one(solarSharePct),
    frameworks: basisList,
  }

  const sheet = (body: ReactNode, className = '') => (
    <article
      lang={lang === 'zh' ? 'zh-CN' : 'en'}
      data-view={view}
      data-assemble={assemble}
      className={`pub-sheet ${className}`}
    >
      {body}
      {view !== 'cover' && (
        <footer className="pub-foot">
          <span>{doc('running', vars)}</span>
          <span>{VIEW_PAGE[view]}</span>
        </footer>
      )}
    </article>
  )

  if (view === 'cover') {
    return sheet(
      <>
        <CoverArt year={year} />
        <p className="pub-cover-org pub-set" style={at(0)}>
          {doc('org')}
        </p>
        <p className="pub-cover-title pub-serif pub-set" style={at(2)}>
          {doc('title')}
        </p>
        <p className="pub-cover-year pub-num pub-set" style={at(3)}>
          {year}
        </p>
        <p className="pub-cover-basis pub-set" style={at(8)}>
          {doc('basis', vars)}
        </p>
      </>,
      'pub-cover',
    )
  }

  if (view === 'letter') {
    return sheet(
      <div className="pub-cols pub-letter">
        <div className="pub-letter-aside pub-set" style={at(0)}>
          <p className="pub-kicker">{doc('letter.kicker')}</p>
          <h4 className="pub-h pub-serif">{doc('letter.title')}</h4>
          <p className="pub-sign pub-set" style={at(9)}>
            <strong>{doc('letter.name')}</strong>
            {doc('letter.role')}
          </p>
        </div>
        <div className="pub-letter-text">
          <Lines i={2}>{doc('letter.p1', vars)}</Lines>
          <Lines i={6}>{doc('letter.p2', vars)}</Lines>
        </div>
      </div>,
    )
  }

  if (view === 'glance') {
    return sheet(
      <>
        <p className="pub-kicker pub-set" style={at(0)}>
          {doc('glance.title', vars)}
        </p>
        <div className="pub-cols pub-glance">
          <div>
            <p className="pub-hero pub-num pub-set" style={at(1)}>
              {whole(EMISSIONS_TOTAL)}
            </p>
            <p className="pub-hero-label pub-set" style={at(2)}>
              {doc('glance.hero')}
            </p>
            <p className="pub-hero-note pub-set" style={at(2)}>
              {doc('glance.heroNote', vars)}
            </p>
            <p className="pub-second pub-set" style={at(8)}>
              <span className="pub-num">{one(solarSharePct)}%</span>
              {doc('glance.solar')}
            </p>
          </div>
          <dl className="pub-ledger">
            {GLANCE_KPIS.map((id, i) => {
              const k = kpi(id)
              if (!k) return null
              const change = changePct(k)
              const Arrow = change > 0 ? ArrowUpRight : ArrowDownRight
              return (
                <div key={id} className="pub-set" style={at(3 + i)}>
                  <dt>{doc(`glance.kpi.${id}`)}</dt>
                  <dd className="pub-delta">
                    <Arrow aria-hidden style={{ display: 'inline', width: '1.1em', height: '1.1em' }} /> {one(change)}%{' '}
                    {doc('glance.vs', vars)}
                  </dd>
                  <dd className="pub-num">
                    {f.number(k.current, { precision: k.precision ?? 0, locale })}
                    <span className="pub-unit">{doc(`glance.unit.${id}`)}</span>
                  </dd>
                </div>
              )
            })}
          </dl>
        </div>
      </>,
    )
  }

  if (view === 'climate') {
    const max = Math.max(...EMISSIONS_TREND.map((d) => d.scope1 + d.scope2))
    return sheet(
      <div className="pub-cols pub-climate">
        <div>
          <h4 className="pub-h pub-serif pub-set" style={at(0)}>
            {doc('chapter')}
          </h4>
          <Lines i={2}>{doc('p1', vars).replace(/\[\d+\]/g, '')}</Lines>
        </div>
        <figure className="pub-chart">
          <figcaption className="pub-set" style={at(1)}>
            {doc('chart')}
            <span className="pub-legend">
              <span>
                <i aria-hidden className="pub-swatch pub-bar-s1" />
                {doc('scope1')}
              </span>
              <span>
                <i aria-hidden className="pub-swatch pub-bar-s2" />
                {doc('scope2')}
              </span>
            </span>
          </figcaption>
          <div className="pub-bars">
            {EMISSIONS_TREND.map((d, i) => {
              const total = d.scope1 + d.scope2
              return (
                <div key={d.offset} className="pub-bar" data-latest={d.offset === 0}>
                  <span className="pub-bar-value pub-set" style={at(6 + i)}>
                    {whole(total)}
                  </span>
                  <span className="pub-bar-stack pub-grow" style={{ ...at(3 + i), height: `${(total / max) * 80}%` }}>
                    <span className="pub-bar-s1" style={{ height: `${(d.scope1 / total) * 100}%` }} />
                    <span className="pub-bar-s2" />
                  </span>
                </div>
              )
            })}
          </div>
          <div aria-hidden className="pub-years">
            {EMISSIONS_TREND.map((d) => (
              <span key={d.offset}>{year + d.offset}</span>
            ))}
          </div>
        </figure>
      </div>,
    )
  }

  const rows = INDEX_ROWS.filter((r) => frameworks.includes(r.framework))
  return sheet(
    <>
      <div className="pub-index-head pub-set" style={at(0)}>
        <h4 className="pub-h pub-serif">{doc('index.title')}</h4>
        <p>{doc('index.note', { n: whole(disclosures) })}</p>
      </div>
      <table className="pub-table" data-dense={rows.length > 6}>
        <thead className="pub-set" style={at(1)}>
          <tr>
            <th scope="col">{doc('index.framework')}</th>
            <th scope="col">{doc('index.disclosure')}</th>
            <th scope="col">{doc('index.topic')}</th>
            <th scope="col">{doc('index.page')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.framework}-${r.code}`} className="pub-set" style={at(2 + i)}>
              <td>{doc(`index.code.${r.framework}`)}</td>
              <td>{r.code}</td>
              <td>{doc(`index.topics.${r.topic}`)}</td>
              <td>{r.page}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>,
  )
}

/**
 * A paragraph of body text. While its page is being set it appears line by
 * line, so it measures how many lines it runs to (the count drives the steps
 * of the reveal in publish.css).
 */
function Lines({ i, children }: { i: number; children: string }) {
  const node = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const el = node.current
    if (!el) return
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight)
    if (lineHeight > 0) el.style.setProperty('--lines', String(Math.max(1, Math.round(el.offsetHeight / lineHeight))))
  }, [])
  return (
    <p ref={node} className="pub-body pub-text" style={at(i)}>
      {children}
    </p>
  )
}

/* The cover's graphic is the report's own headline: four years of Scope 1 and 2 emissions, falling. */
const ART_X = [262, 322, 382, 442]
const ART_TOP = 58
const ART_DROP = 78
const ECHOES = 9

function CoverArt({ year }: { year: number }) {
  const totals = EMISSIONS_TREND.map((d) => d.scope1 + d.scope2)
  const hi = Math.max(...totals)
  const lo = Math.min(...totals)
  const points = totals.map((v, i) => [ART_X[i] ?? 0, ART_TOP + ((hi - v) / (hi - lo || 1)) * ART_DROP] as const)
  const line = (dy: number) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${(y + dy).toFixed(1)}`).join(' ')
  return (
    <svg aria-hidden className="pub-cover-art" viewBox="0 0 476 268" preserveAspectRatio="xMidYMid slice" fill="none">
      {Array.from({ length: ECHOES }, (_, n) => (
        <path
          key={n}
          d={line((n + 1) * 9)}
          pathLength={1}
          className="pub-line"
          style={at(1 + n * 0.35)}
          stroke="var(--pub-on-jade)"
          strokeOpacity={0.42 * (1 - n / ECHOES) ** 1.6}
          strokeWidth={1}
        />
      ))}
      <path
        d={line(0)}
        pathLength={1}
        className="pub-line"
        style={at(1)}
        stroke="var(--pub-on-jade)"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      {points.map(([x, y], i) => {
        const last = i === points.length - 1
        return (
          <g key={x} className="pub-dot" style={at(2.5 + i * 1.6)}>
            {last && <circle cx={x} cy={y} r={7.5} stroke="var(--pub-on-jade)" strokeOpacity={0.5} strokeWidth={1} />}
            <circle cx={x} cy={y} r={last ? 3.6 : 2.6} fill={last ? 'var(--pub-on-jade)' : 'var(--pub-jade)'} />
            <circle cx={x} cy={y} r={last ? 3.6 : 2.6} stroke="var(--pub-on-jade)" strokeWidth={1.5} />
            <text x={x} y={y - 14} textAnchor="middle" fontSize={8} className="pub-cover-tag">
              {year - (points.length - 1 - i)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
