import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, X } from 'lucide-react'
import type { VerifyResult } from '../api'

type Mark = 'ok' | 'fail' | 'pending'

function Row({ mark, testId, children }: { mark: Mark; testId: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className="flex items-start gap-3 px-5 py-3.5" data-testid={testId}>
      <span
        className={`mt-px inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${mark === 'ok' ? 'bg-[var(--status-success)] text-[var(--bg-primary)]' : mark === 'fail' ? 'bg-[var(--status-danger)] text-[var(--bg-primary)]' : 'bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]'}`}
        role="img"
        aria-label={mark === 'ok' ? t('reports.verify.pass') : mark === 'fail' ? t('reports.verify.fail') : t('reports.verify.checking')}
      >
        {mark === 'ok' ? <Check className="h-3 w-3" strokeWidth={3} /> : mark === 'fail' ? <X className="h-3 w-3" strokeWidth={3} /> : <Loader2 className="h-3 w-3 animate-spin" />}
      </span>
      <span className="text-small text-[var(--text-primary)]">{children}</span>
    </li>
  )
}

/** Each check the server ran, plus the reader's own browser recomputing the content hash. */
export default function VerifyChecks({ checks, local }: { checks: VerifyResult['checks']; local: 'pending' | 'match' | 'mismatch' | 'none' }) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="checks-h">
      <h2 id="checks-h" className="type-h2 mb-3 text-[var(--text-primary)]">{t('reports.verify.checksTitle')}</h2>
      <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
        {checks.map(c => (
          <Row key={c.key} mark={c.ok ? 'ok' : 'fail'} testId={`check-${c.key}`}>{t(`reports.verify.check.${c.key}.${c.ok ? 'ok' : 'fail'}`)}</Row>
        ))}
        {local !== 'none' && (
          <Row mark={local === 'match' ? 'ok' : local === 'mismatch' ? 'fail' : 'pending'} testId="check-browser">{t(`reports.verify.browser.${local}`)}</Row>
        )}
      </ul>
    </section>
  )
}
