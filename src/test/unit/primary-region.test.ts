/**
 * PRIMARY_DATA_REGION routing (server/platform/db.ts): the deployment's
 * DATABASE_URL belongs to one region (Singapore = 'apac' for the China
 * client); every other region needs its own DATABASE_URL_<REGION> and fails
 * closed without it.
 */
import { describe, it, expect, afterEach } from 'vitest'
import {
  configuredRegions,
  getDb,
  InvalidPrimaryRegionError,
  isRegionConfigured,
  orgRegion,
  primaryRegion,
  RegionNotConfiguredError,
  regionEnvVar,
} from '../../../server/platform/db'
import { signupRegion } from '../../../api/auth/signup'
import { toResponse } from '../../../server/http/errors'

const APAC = { PRIMARY_DATA_REGION: 'apac', DATABASE_URL: 'postgresql://u@db.sg.example:5432/nexus' }

describe('PRIMARY_DATA_REGION', () => {
  it('defaults to us (back-compatible) and rejects unknown values', () => {
    expect(primaryRegion({})).toBe('us')
    expect(primaryRegion({ PRIMARY_DATA_REGION: ' APAC ' })).toBe('apac')
    expect(() => primaryRegion({ PRIMARY_DATA_REGION: 'mars' })).toThrow(InvalidPrimaryRegionError)
  })

  it('apac primary: apac uses DATABASE_URL, us needs DATABASE_URL_US', () => {
    expect(regionEnvVar('apac', APAC)).toBe('DATABASE_URL')
    expect(regionEnvVar('us', APAC)).toBe('DATABASE_URL_US')
    expect(regionEnvVar('cn', APAC)).toBe('DATABASE_URL_CN')
    expect(isRegionConfigured('apac', APAC)).toBe(true)
    expect(isRegionConfigured('us', APAC)).toBe(false)
    expect(configuredRegions(APAC)).toEqual(['apac'])
    expect(configuredRegions({ ...APAC, DATABASE_URL_CN: 'postgresql://u@cn.example/nexus' })).toEqual(['apac', 'cn'])
  })

  it('unlabelled organisations read as the primary region', () => {
    expect(orgRegion(null, APAC)).toBe('apac')
    expect(orgRegion('nonsense', APAC)).toBe('apac')
    expect(orgRegion('us', APAC)).toBe('us')
    expect(orgRegion(null, {})).toBe('us')
  })

  it('self-serve sign-up defaults to the primary region', () => {
    expect(signupRegion(APAC)).toBe('apac')
    expect(signupRegion({ ...APAC, SIGNUP_REGION: 'us' })).toBeNull()
    expect(signupRegion({ ...APAC, SIGNUP_REGION: 'us', DATABASE_URL_US: APAC.DATABASE_URL })).toBe('us')
    expect(signupRegion({ PRIMARY_DATA_REGION: 'apac' })).toBeNull()
  })

  describe('getDb', () => {
    const saved = { ...process.env }
    afterEach(() => {
      process.env = { ...saved }
    })

    it('routes the primary region to DATABASE_URL and fails closed for an unconfigured one', () => {
      process.env.PRIMARY_DATA_REGION = 'apac'
      process.env.DATABASE_URL = APAC.DATABASE_URL
      delete process.env.DATABASE_URL_US
      expect(getDb('apac')).toBe(getDb())
      let caught: unknown
      try {
        getDb('us')
      } catch (e) {
        caught = e
      }
      expect(caught).toBeInstanceOf(RegionNotConfiguredError)
      const out = toResponse(caught, { locale: 'en', requestId: 'r1' })
      expect(out.status).toBe(503)
      expect(out.body).toMatchObject({ code: 'region_unavailable', region: 'us' })
      expect(JSON.stringify(out.body)).not.toContain('DATABASE_URL')
    })
  })
})
