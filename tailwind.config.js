/** Mainland-China system CJK faces (no CJK web font is downloaded). */
const CJK_FALLBACK = [
  '"PingFang SC"',
  '"Hiragino Sans GB"',
  '"Microsoft YaHei"',
  '"Noto Sans SC"',
  '"Source Han Sans SC"',
]

/**
 * Latin is always self-hosted Inter (public/fonts, see index.css @font-face);
 * Hanzi fall through to the platform face.
 */
const SANS = [
  'InterVariable',
  'Inter',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  ...CJK_FALLBACK,
  'system-ui',
  'sans-serif',
]
const MONO = ['"JetBrains Mono"', 'ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', ...CJK_FALLBACK, 'monospace']

/** @type {import('tailwindcss').Config} */
export default {
  // `dark:` follows the app's colour mode (<html data-color-mode="dark">),
  // not the OS setting, so the Light/Auto/Dark toggle drives it.
  darkMode: ['variant', '&:is([data-color-mode="dark"] *)'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Neutrals — resolve through the CSS tokens so they follow light/dark.
        surface: {
          primary: 'var(--bg-primary)',
          secondary: 'var(--bg-secondary)',
          tertiary: 'var(--bg-tertiary)',
          inverse: 'var(--bg-inverse)',
          'inverse-soft': 'var(--bg-inverse-soft)',
        },
        content: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          tertiary: 'var(--text-tertiary)',
          inverse: 'var(--text-inverse)',
        },
        border: {
          DEFAULT: 'var(--border-default)',
          strong: 'var(--border-strong)',
          subtle: 'var(--border-subtle)',
        },
        brand: {
          DEFAULT: 'var(--color-brand)',
          strong: 'var(--color-brand-strong)',
          soft: 'var(--color-brand-soft)',
        },
        // Semantic status — the only status colours (text / soft fill / line).
        status: {
          success: 'var(--status-success)',
          'success-soft': 'var(--status-success-soft)',
          warning: 'var(--status-warning)',
          'warning-soft': 'var(--status-warning-soft)',
          danger: 'var(--status-danger)',
          'danger-soft': 'var(--status-danger-soft)',
          info: 'var(--status-info)',
          'info-soft': 'var(--status-info-soft)',
          neutral: 'var(--status-neutral)',
          'neutral-soft': 'var(--status-neutral-soft)',
        },
        ink: { DEFAULT: 'var(--bg-inverse)', fg: 'var(--sidebar-fg)' },
        // Legacy DEFAULT/light pairs — resolve through the tokens so they follow
        // light/dark and the leaf brand. (Tailwind's numeric scales stay
        // available but pages must not use them; see the design brief.)
        teal: { DEFAULT: 'var(--color-brand)', light: 'var(--color-brand-soft)' },
        blue: { DEFAULT: 'var(--status-info)', light: 'var(--status-info-soft)' },
        purple: { DEFAULT: 'var(--accent-purple)', light: 'var(--accent-purple-light)' },
        amber: { DEFAULT: 'var(--status-warning)', light: 'var(--status-warning-soft)' },
        red: { DEFAULT: 'var(--status-danger)', light: 'var(--status-danger-soft)' },
        coral: 'var(--chart-5)',
        green: { DEFAULT: 'var(--status-success)', light: 'var(--status-success-soft)' },
      },
      fontFamily: {
        display: SANS,
        body: SANS,
        sans: SANS,
        mono: MONO,
      },
      // One ramp. Legacy keys (xs…5xl) map onto it; the named steps are the
      // vocabulary for new work. `display-lg` is the 40/44 "display" step —
      // named so it doesn't collide with the legacy `.text-display` face class.
      fontSize: {
        micro: ['11px', { lineHeight: '14px' }],
        caption: ['12px', { lineHeight: '16px' }],
        small: ['13px', { lineHeight: '20px' }],
        body: ['14px', { lineHeight: '22px' }],
        lead: ['16px', { lineHeight: '26px' }],
        h3: ['15px', { lineHeight: '22px', letterSpacing: '-0.008em', fontWeight: '600' }],
        h2: ['18px', { lineHeight: '26px', letterSpacing: '-0.014em', fontWeight: '600' }],
        h1: ['26px', { lineHeight: '32px', letterSpacing: '-0.022em', fontWeight: '620' }],
        'display-lg': ['36px', { lineHeight: '40px', letterSpacing: '-0.028em', fontWeight: '630' }],
        'display-xl': ['52px', { lineHeight: '56px', letterSpacing: '-0.032em', fontWeight: '640' }],
        xs: ['12px', { lineHeight: '16px' }],
        sm: ['13px', { lineHeight: '20px' }],
        base: ['14px', { lineHeight: '22px' }],
        lg: ['16px', { lineHeight: '24px' }],
        xl: ['18px', { lineHeight: '26px' }],
        '2xl': ['22px', { lineHeight: '28px' }],
        '3xl': ['26px', { lineHeight: '32px' }],
        '4xl': ['36px', { lineHeight: '40px' }],
        '5xl': ['52px', { lineHeight: '56px' }],
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
        lg: '10px',
        xl: '12px',
        '2xl': '16px',
        panel: '12px',
        full: '9999px',
      },
      // Three elevations only — every Tailwind shadow resolves to one of them.
      boxShadow: {
        sm: 'var(--shadow-card)',
        DEFAULT: 'var(--shadow-card)',
        card: 'var(--shadow-card)',
        md: 'var(--shadow-raised)',
        lg: 'var(--shadow-raised)',
        raised: 'var(--shadow-raised)',
        xl: 'var(--shadow-overlay)',
        '2xl': 'var(--shadow-overlay)',
        overlay: 'var(--shadow-overlay)',
        panel: 'var(--shadow-panel)',
        none: 'none',
      },
      transitionDuration: {
        120: '120ms',
        180: '180ms',
        240: '240ms',
        250: '250ms',
        micro: '120ms',
        fast: '180ms',
        base: '240ms',
        slow: '400ms',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      spacing: {
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        5: '20px',
        6: '24px',
        8: '32px',
        10: '40px',
        12: '48px',
        16: '64px',
        'page-x': 'clamp(1rem, 4vw, 3rem)',
        'page-y': 'clamp(2rem, 5vh, 4rem)',
        section: '4rem',
        card: '2rem',
        'card-y': '1.5rem',
        'card-x': '2rem',
      },
      maxWidth: {
        page: '1280px',
        'page-wide': '1600px',
        'page-narrow': '960px',
        'page-prose': '760px',
      },
    },
  },
  plugins: [],
}
