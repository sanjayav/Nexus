/**
 * China edition basics (E4 / M13): the `cn` residency region fails closed,
 * phone validation, SMS provider gating, and 繁體中文（香港） conversion.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { REGIONS, parseRegion, residencyLabel } from '../../../shared/regions'
import { orgRegion, regionEnvVar } from '../../../server/platform/db'
import { toE164, isValidNationalNumber, formatNational, maskE164 } from '../../../shared/phone'
import { toHantHK, toHantHKDeep, HANT_HK_TERMS } from '../../../shared/zhHant'
import { homePersona } from '../../../shared/home'

describe('cn data-residency region', () => {
  const saved = process.env.DATABASE_URL_CN
  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL_CN
    else process.env.DATABASE_URL_CN = saved
  })

  it('is a known region with its own database URL and an Alibaba Cloud Shanghai label', () => {
    expect(REGIONS).toContain('cn')
    expect(regionEnvVar('cn', {})).toBe('DATABASE_URL_CN')
    expect(residencyLabel('cn', 'en')).toBe('Mainland China (Alibaba Cloud Shanghai)')
    expect(residencyLabel('cn', 'zh')).toMatch(/阿里云/)
  })

  it('parses only known regions; unknown → control plane', () => {
    expect(parseRegion('cn')).toBe('cn')
    expect(parseRegion('mars')).toBeUndefined()
    expect(orgRegion(null, {})).toBe('us')
    expect(orgRegion(null, { PRIMARY_DATA_REGION: 'apac' })).toBe('apac')
  })

  it('getDb("cn") throws instead of falling back when DATABASE_URL_CN is unset', async () => {
    delete process.env.DATABASE_URL_CN
    const { getDb, isRegionConfigured, RegionNotConfiguredError } = await import('../../../server/platform/db')
    expect(isRegionConfigured('cn')).toBe(false)
    expect(() => getDb('cn')).toThrow(RegionNotConfiguredError)
  })

  it('a session token keeps org_region cn', async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret-'.padEnd(64, 'z')
    const { signToken, verifySessionJwt } = await import('../../../server/auth/tokens')
    const tok = await signToken({ sub: 'u', org: 'o', email: 'e@x', org_region: 'cn' })
    expect((await verifySessionJwt(tok))?.org_region).toBe('cn')
  })
})

describe('mobile numbers', () => {
  it('validates per country code', () => {
    expect(toE164('+86', '138 0000 0000')).toBe('+8613800000000')
    expect(toE164('+86', '12800000000')).toBeNull()
    expect(isValidNationalNumber('+852', '5123 4567')).toBe(true)
    expect(isValidNationalNumber('+852', '2123 4567')).toBe(false)
    expect(isValidNationalNumber('+853', '6612 3456')).toBe(true)
    expect(isValidNationalNumber('+853', '2812 3456')).toBe(false)
  })
  it('formats and masks', () => {
    expect(formatNational('+86', '13800000000')).toBe('138 0000 0000')
    expect(formatNational('+852', '51234567')).toBe('5123 4567')
    expect(maskE164('+8613800000105')).toBe('+86 138 **** 0105')
    expect(maskE164('+85251230202')).toBe('+852 **** 0202')
  })
})

describe('SMS provider gating', () => {
  it('demo sender outside production, refusal in production, refusal for an unknown provider', async () => {
    const { smsSender, smsConfigured, DEMO_CODE } = await import('../../../server/notify/sms')
    const demo = smsSender({ NODE_ENV: 'development' })
    expect(demo?.demo).toBe(true)
    expect(await demo!.sendCode('+8613800000000', 'zh')).toBe(DEMO_CODE)
    expect(smsSender({ NODE_ENV: 'production' })).toBeNull()
    expect(smsSender({ VERCEL: '1', VERCEL_ENV: 'preview' })).toBeNull()
    expect(smsSender({ NODE_ENV: 'development', SMS_PROVIDER: 'nope' })).toBeNull()
    expect(smsConfigured({ NODE_ENV: 'development' })).toBe(false)
  })
})

describe('繁體中文（香港） for HKEX exports', () => {
  it('converts characters and applies HKEX terms', async () => {
    expect(await toHantHK('利益相关方参与和公司治理')).toBe('持份者參與和企業管治')
    expect(await toHantHK('温室气体排放（范围1 排放）')).toBe('溫室氣體排放（範圍1 排放）')
    expect(await toHantHK('鉴证报告与佐证材料')).toBe('鑒證報告與證明文件')
  })
  it('uses corner quotes and never double-applies a term', async () => {
    expect(await toHantHK('“治理”')).toBe('「管治」')
    expect(await toHantHK('管治')).toBe('管治')
  })
  it('converts deep objects but leaves ids, numbers and keys alone', async () => {
    const out = await toHantHKDeep({ id: 'abc', value: 12.5, title: '环境数据', rows: [{ label: '能源', ok: true }] })
    expect(out).toEqual({ id: 'abc', value: 12.5, title: '環境數據', rows: [{ label: '能源', ok: true }] })
  })
  it('term table has no self-mappings', () => {
    for (const [from, to] of HANT_HK_TERMS) expect(from).not.toBe(to)
  })
})

describe('home persona', () => {
  it('maps system roles and falls back to permissions for custom roles', () => {
    expect(homePersona({ primaryRole: 'board_signatory' })).toBe('board')
    expect(homePersona({ primaryRole: 'subsidiary_lead' })).toBe('reviewer')
    expect(homePersona({ primaryRole: 'platform_operator' })).toBe('operator')
    expect(homePersona({ primaryRole: null, permissions: ['dashboard.view', 'reports.signoff'] })).toBe('board')
    expect(homePersona({ primaryRole: null, permissions: ['dashboard.view', 'data.enter'] })).toBe('contributor')
    expect(homePersona({ primaryRole: null, permissions: [] })).toBe('viewer')
  })
})
