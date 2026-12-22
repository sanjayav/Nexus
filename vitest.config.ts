import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Two projects:
//   web   — jsdom + msw/i18n setup (components, client libs, most api unit tests)
//   node  — plain Node for server-side tests that need real Node crypto / pg
//           (src/test/node/**). DB-backed suites there self-skip unless
//           NEXUS_TEST_PG_URL points at a local Postgres (see README §Testing).
export default defineConfig({
  plugins: [react()],
  // Never read the repo `.env` (production credentials) into import.meta.env —
  // same rule as vite.config.ts; this folder holds no env files.
  envDir: 'node_modules/.vite-env-none',
  test: {
    globals: true,
    css: false,
    coverage: {
      reporter: ['text', 'html'],
      exclude: ['node_modules', 'dist', 'scripts/**', 'tests/**'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'web',
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          exclude: ['node_modules', 'dist', 'tests/**', 'e2e/**', 'src/test/node/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/test/node/**/*.test.ts'],
          // DB suites share one throwaway database each; keep files serial.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
})
