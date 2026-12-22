import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseDotenv } from 'dotenv'
import { defineConfig, type UserConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Env files the frontend tooling may read — the Vite twin of
 * scripts/_env.ts `envFilesFor()`.
 *
 * The repo `.env` holds PRODUCTION credentials, so a local `vite`, `vite build`
 * or `vite preview` must never read it: any VITE_* key there would be baked
 * into a local bundle, and VERCEL_API_URL would point the dev proxy at
 * production. Vite's own loader reads `.env` unconditionally, so this config
 * turns it off (`envDir` → a folder with no env files) and loads only:
 *
 *   local (default)   .env.development.local, .env.<mode>.local
 *   deploy build      .env, .env.<mode>         (only when VERCEL=1)
 *
 * NODE_ENV can't be the switch here: Vite sets NODE_ENV=production itself for
 * every `vite build` before it loads this file. The deploy signal is VERCEL=1,
 * which Vercel sets on its build machines (where `.env` is not uploaded — it is
 * gitignored — and the project's env vars arrive in process.env anyway).
 * Variables already exported in the shell always win over files.
 */
export function viteEnvFiles(mode: string, shell: Record<string, string | undefined> = process.env): string[] {
  const files = shell.VERCEL === '1' ? ['.env', `.env.${mode}`] : ['.env.development.local', `.env.${mode}.local`]
  return [...new Set(files)]
}

/** Reads the allowed env files (first file to define a key wins; the shell wins over all). */
export function loadViteEnv(
  root: string,
  mode: string,
  shell: Record<string, string | undefined> = process.env,
): { env: Record<string, string>; files: string[] } {
  const env: Record<string, string> = {}
  const files = viteEnvFiles(mode, shell).filter((f) => existsSync(resolve(root, f)))
  for (const file of files) {
    const parsed = parseDotenv(readFileSync(resolve(root, file)))
    for (const [k, v] of Object.entries(parsed)) if (!(k in env)) env[k] = v
  }
  for (const [k, v] of Object.entries(shell)) if (v !== undefined) env[k] = v
  return { env, files }
}

/**
 * Keys that must never be set for a production build. VITE_DEMO_PASSWORD is
 * retired: the demo is explored without a password (GET/POST /api/auth/demo)
 * and no code reads the variable any more. A production deploy that still
 * carries it fails the build, so a stale copy of the shared demo password is
 * removed from Vercel instead of lingering next to the bundle.
 */
export const FORBIDDEN_IN_PRODUCTION = ['VITE_DEMO_PASSWORD'] as const

/** Throws when a production deploy build (VERCEL=1, VERCEL_ENV=production) would bake a forbidden key into the bundle. */
export function assertDeployEnvSafe(env: Record<string, string | undefined>): void {
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'production') return
  const present = FORBIDDEN_IN_PRODUCTION.filter((k) => (env[k] ?? '').trim() !== '')
  if (present.length > 0) {
    throw new Error(
      `Refusing to build for production: ${present.join(', ')} is set. ` +
        'Remove it from the Production environment variables in Vercel (it is for preview and local builds only).',
    )
  }
}

const ROOT = fileURLToPath(new URL('.', import.meta.url))
/** A folder that holds no env files, so Vite's built-in loader finds nothing. */
const NO_ENV_DIR = resolve(ROOT, 'node_modules/.vite-env-none')

// Vite serves the frontend; `npm run dev:api` (or `vercel dev`) serves api/*.ts.
// Proxy /api → VERCEL_API_URL (default http://localhost:3000). Set it in
// .env.development.local to point at another local API.
export default defineConfig(({ mode }): UserConfig => {
  // Check the platform's variables before any file is read, then the merged set.
  assertDeployEnvSafe(process.env)
  const { env } = loadViteEnv(ROOT, mode)
  assertDeployEnvSafe(env)
  // Expose file-loaded VITE_* keys the way Vite exposes shell VITE_* vars.
  for (const [k, v] of Object.entries(env)) {
    if (k.startsWith('VITE_') && process.env[k] === undefined) process.env[k] = v
  }
  const apiTarget = env.VERCEL_API_URL || 'http://localhost:3000'
  return {
    envDir: NO_ENV_DIR,
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          // Split heavy deps into their own chunks so the main index-*.js stays small.
          // react-pdf is route-specific; recharts/react-vendor are shared
          // but still big enough to cache independently of app code.
          // (Rolldown's `codeSplitting.groups[].name(id)` is the successor of Rollup's
          // `manualChunks(id)`: return a chunk name, or null to leave the module to
          // automatic splitting.)
          codeSplitting: {
            groups: [
              {
                name: (id) => {
                  // Keep Vite's preload helper out of feature chunks; otherwise it lands
                  // in an arbitrary heavy chunk that every page then preloads.
                  if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'react-vendor'
                  if (!id.includes('node_modules')) return null
                  if (id.includes('@react-pdf') || id.includes('pdfjs-dist')) return 'pdf'
                  if (id.includes('recharts') || id.includes('d3-')) return 'recharts'
                  if (
                    id.includes('/react/') ||
                    id.includes('/react-dom/') ||
                    id.includes('/react-router-dom/') ||
                    id.includes('/react-router/') ||
                    id.includes('/scheduler/')
                  ) {
                    return 'react-vendor'
                  }
                  return null
                },
              },
            ],
          },
        },
      },
    },
  }
})
