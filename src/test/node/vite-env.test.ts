import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// vite.config.ts belongs to the tsconfig.node.json project, so src/ can't import
// it statically (TS6305). Load it at runtime and type the parts under test.
type Shell = Record<string, string | undefined>
interface ViteConfigModule {
  default: (env: { mode: string; command: 'serve' | 'build' }) => { envDir?: string }
  viteEnvFiles: (mode: string, shell?: Shell) => string[]
  loadViteEnv: (root: string, mode: string, shell?: Shell) => { env: Record<string, string>; files: string[] }
  assertDeployEnvSafe: (env: Shell) => void
}
const CONFIG_PATH = '../../../vite.config.ts'
let viteEnvFiles: ViteConfigModule['viteEnvFiles']
let loadViteEnv: ViteConfigModule['loadViteEnv']
let viteConfig: ViteConfigModule['default']
let assertDeployEnvSafe: ViteConfigModule['assertDeployEnvSafe']
beforeAll(async () => {
  const mod = (await import(/* @vite-ignore */ CONFIG_PATH)) as ViteConfigModule
  ;({ viteEnvFiles, loadViteEnv, assertDeployEnvSafe, default: viteConfig } = mod)
})

// The repo `.env` holds production credentials: local dev/build/preview must never read it.
describe('vite env loading', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  function fixture() {
    dir = mkdtempSync(join(tmpdir(), 'vite-env-'))
    writeFileSync(join(dir, '.env'), 'VERCEL_API_URL=https://prod.example.com\nVITE_SENTRY_DSN=prod-dsn\n')
    writeFileSync(join(dir, '.env.development.local'), 'VERCEL_API_URL=http://localhost:3206\nVITE_LOCAL_ONLY=1\n')
    writeFileSync(join(dir, '.env.production.local'), 'VITE_BUILD_FLAG=local-build\n')
    return dir
  }

  it('reads only the .local files outside a deploy build, for every mode', () => {
    expect(viteEnvFiles('development', {})).toEqual(['.env.development.local'])
    expect(viteEnvFiles('production', {})).toEqual(['.env.development.local', '.env.production.local'])
    expect(viteEnvFiles('production', { NODE_ENV: 'production' })).not.toContain('.env')
  })

  it('reads .env only on the deploy platform (VERCEL=1)', () => {
    expect(viteEnvFiles('production', { VERCEL: '1' })).toEqual(['.env', '.env.production'])
  })

  it('never picks up production values from .env in a local dev or build', () => {
    const root = fixture()
    const dev = loadViteEnv(root, 'development', {})
    expect(dev.files).toEqual(['.env.development.local'])
    expect(dev.env.VERCEL_API_URL).toBe('http://localhost:3206')
    expect(dev.env.VITE_SENTRY_DSN).toBeUndefined()

    // `vite build` runs with NODE_ENV=production set by Vite itself — still no `.env`.
    const build = loadViteEnv(root, 'production', { NODE_ENV: 'production' })
    expect(build.files).toEqual(['.env.development.local', '.env.production.local'])
    expect(build.env.VITE_SENTRY_DSN).toBeUndefined()
    expect(build.env.VITE_BUILD_FLAG).toBe('local-build')
  })

  it('lets the shell win over files', () => {
    const root = fixture()
    const { env } = loadViteEnv(root, 'development', { VERCEL_API_URL: 'http://localhost:9999' })
    expect(env.VERCEL_API_URL).toBe('http://localhost:9999')
  })

  it("turns off Vite's built-in env loader", () => {
    const resolved = viteConfig({ mode: 'development', command: 'serve' })
    expect(resolved.envDir).toMatch(/node_modules[\\/]\.vite-env-none$/)
  })
})

// The demo password must never ship in a production bundle.
describe('production deploy guard', () => {
  it('fails a production deploy build that carries VITE_DEMO_PASSWORD', () => {
    expect(() =>
      assertDeployEnvSafe({ VERCEL: '1', VERCEL_ENV: 'production', VITE_DEMO_PASSWORD: 'demo2026' }),
    ).toThrow(/VITE_DEMO_PASSWORD/)
  })

  it('allows preview deploys and local builds to set it', () => {
    expect(() =>
      assertDeployEnvSafe({ VERCEL: '1', VERCEL_ENV: 'preview', VITE_DEMO_PASSWORD: 'demo2026' }),
    ).not.toThrow()
    expect(() => assertDeployEnvSafe({ VITE_DEMO_PASSWORD: 'demo2026' })).not.toThrow()
  })

  it('allows a production deploy without it (blank counts as unset)', () => {
    expect(() => assertDeployEnvSafe({ VERCEL: '1', VERCEL_ENV: 'production' })).not.toThrow()
    expect(() => assertDeployEnvSafe({ VERCEL: '1', VERCEL_ENV: 'production', VITE_DEMO_PASSWORD: '  ' })).not.toThrow()
  })

  it('runs inside the Vite config itself', () => {
    const saved = { ...process.env }
    try {
      Object.assign(process.env, { VERCEL: '1', VERCEL_ENV: 'production', VITE_DEMO_PASSWORD: 'demo2026' })
      expect(() => viteConfig({ mode: 'production', command: 'build' })).toThrow(/Refusing to build for production/)
    } finally {
      for (const k of ['VERCEL', 'VERCEL_ENV', 'VITE_DEMO_PASSWORD']) {
        if (saved[k] === undefined) Reflect.deleteProperty(process.env, k)
        else process.env[k] = saved[k]
      }
    }
  })
})
