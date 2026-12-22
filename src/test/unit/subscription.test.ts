/**
 * shared/subscription.ts — the one computation of trial state the API (session,
 * read-only gate, reminders) and the SPA (banner) both use.
 */
import { describe, it, expect } from 'vitest'
import { dueTrialNotice, isReadOnly, parsePlan, subscriptionOf } from '../../../shared/subscription'

const DAY = 24 * 60 * 60 * 1000
const END = new Date('2027-03-21T12:00:00.000Z')
const at = (ms: number) => new Date(END.getTime() + ms)

describe('subscriptionOf', () => {
  it('a dated trial counts started days, rounding up', () => {
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(-90 * DAY))).toMatchObject({
      state: 'trial',
      daysLeft: 90,
    })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(-12 * DAY + 1))).toMatchObject({
      state: 'trial',
      daysLeft: 12,
    })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END.toISOString() }, at(-12 * DAY))).toMatchObject({
      daysLeft: 12,
      trialEndsAt: END.toISOString(),
    })
  })

  it('the last day reads 1 until the expiry instant, which is expired with 0 days', () => {
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(-DAY + 1))).toMatchObject({
      state: 'trial',
      daysLeft: 1,
    })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(-1))).toMatchObject({ state: 'trial', daysLeft: 1 })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(0))).toMatchObject({
      state: 'trial_expired',
      daysLeft: 0,
    })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(30 * DAY))).toMatchObject({
      state: 'trial_expired',
      daysLeft: 0,
    })
  })

  it('non-trial plans are active and ignore any date', () => {
    for (const plan of ['standard', 'enterprise']) {
      expect(subscriptionOf({ plan, trialEndsAt: END }, at(DAY))).toEqual({
        plan,
        state: 'active',
        trialEndsAt: null,
        daysLeft: null,
        upgradeRequested: false,
      })
    }
  })

  it('a trial without an end date (operator-provisioned) never expires', () => {
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: null })).toEqual({
      plan: 'trial',
      state: 'trial',
      trialEndsAt: null,
      daysLeft: null,
      upgradeRequested: false,
    })
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: undefined }).state).toBe('trial')
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: 'not a date' }).state).toBe('trial')
  })

  it('unknown plans read as standard; the request flag passes through', () => {
    expect(parsePlan('gold')).toBe('standard')
    expect(parsePlan(null)).toBe('standard')
    expect(subscriptionOf({ plan: 'trial', trialEndsAt: END, upgradeRequested: true }, at(-DAY)).upgradeRequested).toBe(
      true,
    )
  })

  it('only an expired trial is read-only', () => {
    expect(isReadOnly(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(0)))).toBe(true)
    expect(isReadOnly(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(-1)))).toBe(false)
    expect(isReadOnly(subscriptionOf({ plan: 'standard', trialEndsAt: null }))).toBe(false)
  })
})

describe('dueTrialNotice', () => {
  const due = (ms: number) => dueTrialNotice(subscriptionOf({ plan: 'trial', trialEndsAt: END }, at(ms)))
  it('picks the most urgent notice that applies', () => {
    expect(due(-15 * DAY)).toBeNull()
    expect(due(-14 * DAY)).toBe('d14')
    expect(due(-8 * DAY)).toBe('d14')
    expect(due(-7 * DAY)).toBe('d7')
    expect(due(-2 * DAY)).toBe('d7')
    expect(due(-DAY)).toBe('d1')
    expect(due(-1)).toBe('d1')
    expect(due(0)).toBe('expired')
  })
  it('sends nothing for undated trials or paid plans', () => {
    expect(dueTrialNotice(subscriptionOf({ plan: 'trial', trialEndsAt: null }))).toBeNull()
    expect(dueTrialNotice(subscriptionOf({ plan: 'enterprise', trialEndsAt: null }))).toBeNull()
  })
})
