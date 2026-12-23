/**
 * Tailwind theme for the Nexus design system. Every value resolves through a
 * CSS token in src/index.css, so light/dark and the zh type ramp follow the
 * tokens and there is exactly one definition of each stack, size and radius.
 */

/** @type {import('tailwindcss').Config} */
export default {
  // `dark:` follows the app's colour mode (<html data-color-mode="dark">),
  // not the OS setting, so the Light/Auto/Dark toggle drives it.
  darkMode: ['variant', '&:is([data-color-mode="dark"] *)'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    // Latin face first, then the Han faces (Nexus Sans SC on zh pages, then the platform's).
    fontFamily: {
      sans: ['var(--font-sans)'],
      serif: ['var(--font-serif)'],
      display: ['var(--font-display)'],
      figure: ['var(--font-figure)'],
      mono: ['var(--font-mono)'],
    },
    // The one ramp. Sizes and line-heights are tokens, so zh swaps in its own
    // steps (12 px floor, looser leading) without a second set of classes.
    fontSize: {
      micro: ['var(--fs-micro)', { lineHeight: 'var(--lh-micro)' }],
      caption: ['var(--fs-caption)', { lineHeight: 'var(--lh-caption)' }],
      small: ['var(--fs-small)', { lineHeight: 'var(--lh-small)' }],
      body: ['var(--fs-body)', { lineHeight: 'var(--lh-body)' }],
      lead: ['var(--fs-lead)', { lineHeight: 'var(--lh-lead)' }],
      h3: ['var(--fs-h3)', { lineHeight: 'var(--lh-h3)', fontWeight: '600' }],
      h2: ['var(--fs-h2)', { lineHeight: 'var(--lh-h2)', letterSpacing: 'var(--ls-h2)', fontWeight: 'var(--fw-h2)' }],
      h1: ['var(--fs-h1)', { lineHeight: 'var(--lh-h1)', letterSpacing: 'var(--ls-h1)', fontWeight: 'var(--fw-h1)' }],
      display: [
        'var(--fs-display)',
        { lineHeight: 'var(--lh-display)', letterSpacing: 'var(--ls-display)', fontWeight: 'var(--fw-display)' },
      ],
      // Tailwind's default names, mapped onto the same steps.
      xs: ['var(--fs-caption)', { lineHeight: 'var(--lh-caption)' }],
      sm: ['var(--fs-small)', { lineHeight: 'var(--lh-small)' }],
      base: ['var(--fs-body)', { lineHeight: 'var(--lh-body)' }],
      lg: ['var(--fs-lead)', { lineHeight: 'var(--lh-lead)' }],
    },
    // 400 / 500 / 600 only. `bold` resolves to 600 so nothing renders heavier.
    fontWeight: {
      normal: '400',
      medium: '500',
      semibold: '600',
      bold: '600',
    },
    // Three radii: 6 controls · 10 panels · 14 floating layers (+ full for chips).
    borderRadius: {
      none: '0',
      sm: 'var(--radius-control)',
      DEFAULT: 'var(--radius-control)',
      md: 'var(--radius-control)',
      control: 'var(--radius-control)',
      lg: 'var(--radius-panel)',
      xl: 'var(--radius-panel)',
      panel: 'var(--radius-panel)',
      float: 'var(--radius-float)',
      full: '9999px',
    },
    // One shadow, for layers that float. The other names resolve to it or to nothing.
    boxShadow: {
      none: 'none',
      sm: 'var(--shadow-card)',
      DEFAULT: 'var(--shadow-card)',
      md: 'var(--shadow-card)',
      card: 'var(--shadow-card)',
      raised: 'var(--shadow-raised)',
      overlay: 'var(--shadow-overlay)',
      lg: 'var(--shadow-overlay)',
      xl: 'var(--shadow-overlay)',
      panel: 'var(--shadow-panel)',
      focus: 'var(--shadow-focus)',
    },
    extend: {
      colors: {
        // Neutrals — resolve through the CSS tokens so they follow light/dark.
        surface: {
          primary: 'var(--bg-primary)',
          secondary: 'var(--bg-secondary)',
          tertiary: 'var(--bg-tertiary)',
          inverse: 'var(--bg-inverse)',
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
          control: 'var(--border-control)',
          subtle: 'var(--border-subtle)',
        },
        // The single accent (jade): links, focus, selection, AI provenance, the primary action.
        accent: {
          DEFAULT: 'var(--color-accent)',
          strong: 'var(--color-accent-strong)',
          solid: 'var(--color-accent-solid)',
          'solid-hover': 'var(--color-accent-solid-hover)',
          on: 'var(--color-on-accent)',
          tint: 'var(--color-accent-tint)',
          line: 'var(--color-accent-line)',
        },
        // Semantic status — the only status colours (text / soft fill).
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
      },
      transitionDuration: {
        120: '120ms',
        180: '180ms',
        240: '240ms',
        micro: 'var(--dur-micro)',
        fast: 'var(--dur-fast)',
        base: 'var(--dur-base)',
        slow: 'var(--dur-base)',
      },
      transitionTimingFunction: {
        out: 'var(--ease-out)',
      },
      spacing: {
        gutter: 'var(--page-gutter)',
        section: 'var(--section-gap)',
        control: 'var(--control-h)',
      },
      maxWidth: {
        page: '1280px',
        'page-wide': '1600px',
        'page-narrow': '960px',
        measure: 'var(--measure)',
      },
    },
  },
  plugins: [],
}
