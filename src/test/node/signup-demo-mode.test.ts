import { describe, it, expect } from 'vitest'
import { isDeployed, signupDemoMode } from '../../../api/auth/signup'

// The fixed 000000 sign-up code must never be accepted on a deployment.
describe('self-serve sign-up demo mode', () => {
  it('is on only locally, with no email provider', () => {
    expect(signupDemoMode({ NODE_ENV: 'development' }, false)).toBe(true)
    expect(signupDemoMode({ NODE_ENV: 'test', CI: '1' }, false)).toBe(true)
  })

  it('is off whenever an email provider is configured', () => {
    expect(signupDemoMode({ NODE_ENV: 'development' }, true)).toBe(false)
  })

  it('is off on any deployment, whatever NODE_ENV says', () => {
    expect(signupDemoMode({ NODE_ENV: 'production' }, false)).toBe(false)
    expect(signupDemoMode({ VERCEL: '1', VERCEL_ENV: 'preview' }, false)).toBe(false)
    expect(signupDemoMode({ VERCEL: '1', NODE_ENV: 'development' }, false)).toBe(false)
    expect(isDeployed({ VERCEL: '1' })).toBe(true)
    expect(isDeployed({ NODE_ENV: 'development' })).toBe(false)
  })
})
