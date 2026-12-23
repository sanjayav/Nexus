/**
 * The Future Reporting run (src/features/future/run.ts): stage order, the
 * clock's ticks, pause / next / back / jump / replay, speed and the
 * reduced-motion mode, plus the sample dataset's arithmetic (mock.ts).
 */
import { describe, expect, it } from 'vitest'
import {
  INITIAL_RUN,
  SPEEDS,
  STAGE_BEATS,
  STAGE_KEYS,
  beatDuration,
  lastBeat,
  runReducer,
  stageKey,
  stageProgress,
  stageStatus,
  type RunAction,
  type RunState,
} from '../../features/future/run'
import {
  ANOMALY,
  DEFAULT_FRAMEWORKS,
  FINGERPRINT,
  FINGERPRINT_SHORT,
  FRAMEWORK_OPTIONS,
  INDEX_ROWS,
  KPIS,
  REPORT_PAGES,
  REPORT_VIEWS,
  SIGN_CHAIN,
  SITE_COUNT,
  VIEW_PAGE,
  anomalyCorrected,
  anomalyJumpPct,
  changePct,
  defaultConfig,
  exportFileName,
  initialDocLanguage,
  publicAddress,
  runTotals,
  yearOptions,
} from '../../features/future/mock'
import { SPINE_STAGES } from '../../lib/journey'
import en from '../../i18n/locales/en/future.json'
import zh from '../../i18n/locales/zh/future.json'

const run = (state: RunState, ...actions: RunAction[]) => actions.reduce(runReducer, state)
const ticks = (n: number): RunAction[] => Array.from({ length: n }, () => ({ type: 'tick' }) as const)
const started = (reduced = false) => run(INITIAL_RUN, { type: 'start', reduced })
const LAST = STAGE_KEYS.length - 1
const allBeats = STAGE_KEYS.reduce((n, k) => n + STAGE_BEATS[k].length, 0)

describe('future run: stages', () => {
  it('follows the product cycle, in order', () => {
    expect([...STAGE_KEYS]).toEqual([...SPINE_STAGES])
    for (const key of STAGE_KEYS) expect(STAGE_BEATS[key].length).toBeGreaterThanOrEqual(4)
  })

  it('is idle until started and ignores everything but start', () => {
    expect(INITIAL_RUN.status).toBe('idle')
    for (const type of ['tick', 'pause', 'resume', 'next', 'back'] as const) {
      expect(run(INITIAL_RUN, { type })).toEqual(INITIAL_RUN)
    }
    expect(run(INITIAL_RUN, { type: 'jump', stage: 3 })).toEqual(INITIAL_RUN)
    expect(stageProgress(INITIAL_RUN)).toBe(0)
  })
})

describe('future run: playing', () => {
  it('starts on the first beat of Plan with the clock running', () => {
    expect(started()).toMatchObject({ status: 'running', stage: 0, beat: 0, playing: true, reduced: false })
  })

  it('advances beat by beat, then stage by stage, and finishes on Publish', () => {
    let s = started()
    s = run(s, ...ticks(STAGE_BEATS.plan.length - 1))
    expect([stageKey(s), s.beat]).toEqual(['plan', lastBeat(0)])
    s = run(s, { type: 'tick' })
    expect([stageKey(s), s.beat, s.playing]).toEqual(['collect', 0, true])
    s = run(started(), ...ticks(allBeats - 1))
    expect([s.status, stageKey(s), s.beat]).toEqual(['running', 'publish', lastBeat(LAST)])
    s = run(s, { type: 'tick' })
    expect(s).toMatchObject({ status: 'done', stage: LAST, beat: lastBeat(LAST), playing: false })
    expect(run(s, { type: 'tick' })).toBe(s)
  })

  it('pauses and resumes without losing its place', () => {
    const paused = run(started(), ...ticks(2), { type: 'pause' })
    expect(paused).toMatchObject({ stage: 0, beat: 2, playing: false })
    expect(run(paused, { type: 'tick' })).toBe(paused)
    expect(run(paused, { type: 'resume' }, { type: 'tick' })).toMatchObject({ stage: 0, beat: 3, playing: true })
  })

  it('skips to the first beat of the next stage while playing', () => {
    expect(run(started(), ...ticks(2), { type: 'next' })).toMatchObject({ stage: 1, beat: 0, playing: true })
  })

  it('holds each beat for its duration divided by the speed', () => {
    const s = started()
    expect(beatDuration(s)).toBe(STAGE_BEATS.plan[0])
    expect(beatDuration(run(s, { type: 'speed', speed: 2 }))).toBe(STAGE_BEATS.plan[0] / 2)
    expect(beatDuration(run(s, { type: 'speed', speed: 0.5 }))).toBe(STAGE_BEATS.plan[0] * 2)
    expect([...SPEEDS]).toContain(1)
  })
})

describe('future run: stepping', () => {
  it('Next finishes a half-shown stage first, then moves to the next one finished', () => {
    const paused = run(started(), { type: 'tick' }, { type: 'pause' })
    const finished = run(paused, { type: 'next' })
    expect(finished).toMatchObject({ stage: 0, beat: lastBeat(0), playing: false })
    expect(run(finished, { type: 'next' })).toMatchObject({ stage: 1, beat: lastBeat(1), playing: false })
  })

  it('Next on the finished last stage completes the run', () => {
    const atEnd = run(started(), { type: 'pause' }, { type: 'jump', stage: LAST })
    expect(atEnd).toMatchObject({ status: 'running', stage: LAST, beat: lastBeat(LAST) })
    expect(run(atEnd, { type: 'next' }).status).toBe('done')
  })

  it('Back pauses and shows the previous stage finished; on Plan it stays on Plan', () => {
    const s = run(started(), ...ticks(STAGE_BEATS.plan.length + 1), { type: 'back' })
    expect(s).toMatchObject({ stage: 0, beat: lastBeat(0), playing: false })
    expect(run(s, { type: 'back' })).toMatchObject({ stage: 0, beat: lastBeat(0), playing: false })
  })

  it('jump opens a stage from its first beat while playing and finished while paused', () => {
    expect(run(started(), { type: 'jump', stage: 3 })).toMatchObject({ stage: 3, beat: 0, playing: true })
    expect(run(started(), { type: 'pause' }, { type: 'jump', stage: 3 })).toMatchObject({
      stage: 3,
      beat: lastBeat(3),
      playing: false,
    })
  })

  it('ignores a jump to a stage that does not exist', () => {
    const s = started()
    for (const stage of [-1, STAGE_KEYS.length, 1.5, Number.NaN]) expect(run(s, { type: 'jump', stage })).toBe(s)
  })

  it('a jump after the end reopens a stage without restarting the clock', () => {
    const done = run(started(), ...ticks(allBeats))
    expect(done.status).toBe('done')
    expect(run(done, { type: 'jump', stage: 1 })).toMatchObject({
      status: 'running',
      stage: 1,
      beat: lastBeat(1),
      playing: false,
    })
  })

  it('replay starts again from Plan and keeps the speed; exit returns to the setup', () => {
    const done = run(started(), { type: 'speed', speed: 2 }, ...ticks(allBeats))
    expect(run(done, { type: 'replay' })).toMatchObject({
      status: 'running',
      stage: 0,
      beat: 0,
      playing: true,
      speed: 2,
    })
    expect(run(done, { type: 'exit' })).toMatchObject({ status: 'idle', stage: 0, beat: 0, playing: false, speed: 2 })
  })

  it('marks stages done, current and upcoming for the rail', () => {
    const s = run(started(), { type: 'jump', stage: 2 })
    expect(STAGE_KEYS.map((_, i) => stageStatus(s, i))).toEqual([
      'done',
      'done',
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
    ])
    const done = run(started(), ...ticks(allBeats))
    expect(STAGE_KEYS.map((_, i) => stageStatus(done, i))).toEqual(STAGE_KEYS.map(() => 'done'))
    expect(stageProgress(run(started(), { type: 'tick' }))).toBeCloseTo(2 / STAGE_BEATS.plan.length)
  })
})

describe('future run: reduced motion', () => {
  it('never autoplays: every stage opens finished and resume does nothing', () => {
    const s = started(true)
    expect(s).toMatchObject({ status: 'running', stage: 0, beat: lastBeat(0), playing: false, reduced: true })
    expect(run(s, { type: 'tick' })).toBe(s)
    expect(run(s, { type: 'resume' })).toBe(s)
    expect(run(s, { type: 'next' })).toMatchObject({ stage: 1, beat: lastBeat(1), playing: false })
    expect(run(s, { type: 'jump', stage: 4 })).toMatchObject({ stage: 4, beat: lastBeat(4), playing: false })
    expect(run(s, { type: 'replay' })).toMatchObject({ stage: 0, beat: lastBeat(0), playing: false, reduced: true })
  })

  it('walks to the end with Next alone', () => {
    const s = run(started(true), ...Array.from({ length: STAGE_KEYS.length }, () => ({ type: 'next' }) as const))
    expect(s.status).toBe('done')
  })

  it('stops the clock and finishes the stage when motion is switched off mid-run', () => {
    const s = run(started(), { type: 'tick' }, { type: 'reducedMotion', reduced: true })
    expect(s).toMatchObject({ stage: 0, beat: lastBeat(0), playing: false, reduced: true })
    const back = run(s, { type: 'reducedMotion', reduced: false })
    expect(back).toMatchObject({ reduced: false, playing: false })
    expect(run(back, { type: 'resume' }).playing).toBe(true)
    expect(run(INITIAL_RUN, { type: 'reducedMotion', reduced: true }, { type: 'start' })).toMatchObject({
      playing: false,
      reduced: true,
    })
  })
})

describe('future sample data', () => {
  it('totals follow the chosen frameworks and stay consistent', () => {
    const all = runTotals(FRAMEWORK_OPTIONS.map((f) => f.id))
    const one = runTotals(['gri'])
    expect(one).toMatchObject({ disclosures: 117, metrics: 117, reused: 0 })
    expect(all.disclosures).toBe(FRAMEWORK_OPTIONS.reduce((n, f) => n + f.disclosures, 0))
    expect(all.metrics + all.reused).toBe(all.disclosures)
    expect(all.metrics).toBeLessThan(all.disclosures)
    expect(all.values).toBe(all.metrics * SITE_COUNT)
    expect(all.evidenceLinked).toBeLessThanOrEqual(all.values)
    expect(runTotals([])).toMatchObject({ disclosures: 0, metrics: 0, values: 0 })
  })

  it('the flagged base really is about 40% up, and the fix brings it back in line', () => {
    expect(ANOMALY.monthly.reduce((a, b) => a + b, 0)).toBeCloseTo(ANOMALY.reported, 5)
    expect(anomalyJumpPct).toBeGreaterThan(40)
    expect(anomalyJumpPct).toBeLessThan(41)
    expect(anomalyCorrected).toBeCloseTo(53.9, 5)
  })

  it('year-on-year changes are computed from the two years shown', () => {
    const scope1 = KPIS.find((k) => k.id === 'scope1')!
    expect(changePct(scope1)).toBeCloseTo(-7.16, 1)
  })

  it('prefills the year and framework from the workspace when it has them', () => {
    const today = new Date('2026-12-23T00:00:00Z')
    expect(yearOptions(today)).toEqual([2026, 2025, 2024])
    expect(yearOptions(new Date('2027-03-01T00:00:00Z'))[0]).toBe(2026)
    const base = defaultConfig({ uiLanguage: 'en', today })
    expect(base).toMatchObject({ year: 2026, frameworks: DEFAULT_FRAMEWORKS, language: 'both', focus: '' })
    expect(defaultConfig({ periodLabel: 'FY2025', uiLanguage: 'en', today }).year).toBe(2025)
    expect(defaultConfig({ periodLabel: 'FY2019', uiLanguage: 'en', today }).year).toBe(2026)
    expect(defaultConfig({ activeFramework: 'issb-s2', uiLanguage: 'en', today }).frameworks).toEqual([
      'hkex',
      'sse',
      'gri',
      'issb',
    ])
    expect(defaultConfig({ activeFramework: 'csrd-e1', uiLanguage: 'en', today }).frameworks).toEqual(
      DEFAULT_FRAMEWORKS,
    )
  })

  it('the published report is consistent with the rest of the run', () => {
    // One beat per page the agent typesets, then export, filing packs, publication and the summary.
    expect(STAGE_BEATS.publish).toHaveLength(REPORT_VIEWS.length + 4)
    for (const view of REPORT_VIEWS) expect(VIEW_PAGE[view]).toBeLessThanOrEqual(REPORT_PAGES)
    for (const f of FRAMEWORK_OPTIONS) {
      const rows = INDEX_ROWS.filter((r) => r.framework === f.id)
      expect(rows.map((r) => r.topic).sort()).toEqual(['emissions', 'energy'])
      for (const r of rows) expect(r.page).toBeLessThanOrEqual(REPORT_PAGES)
    }
    expect(runTotals(DEFAULT_FRAMEWORKS).signOffs).toBe(SIGN_CHAIN.length)
    expect(exportFileName(2026, '.pdf')).toBe('Aeiforo-ESG-2026.pdf')
    // The public address is on a reserved domain: it can never be a real site.
    expect(publicAddress(2026)).toMatch(/^aeiforo-group\.example\//)
    expect(FINGERPRINT.startsWith(FINGERPRINT_SHORT.slice(0, 8))).toBe(true)
    expect(FINGERPRINT.endsWith(FINGERPRINT_SHORT.slice(-4))).toBe(true)
  })

  it('every stage has a caption for each of its beats, in both languages', () => {
    for (const locale of [en, zh]) {
      for (const key of STAGE_KEYS) expect(locale.stages[key].beats).toHaveLength(STAGE_BEATS[key].length)
    }
  })

  it('opens the draft in the chosen language, or the UI language for a bilingual report', () => {
    const config = defaultConfig({ uiLanguage: 'en' })
    expect(initialDocLanguage(config, 'zh-CN')).toBe('zh')
    expect(initialDocLanguage(config, 'en')).toBe('en')
    expect(initialDocLanguage({ ...config, language: 'zh' }, 'en')).toBe('zh')
  })
})
