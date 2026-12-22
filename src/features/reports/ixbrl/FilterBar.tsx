import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, StatusPill, controlClass } from '../../../ui'
import type { IxbrlParams } from './queries'

/**
 * Document parameters — year, framework ids and whether unapproved values
 * are included. They live in the URL (?year, ?frameworks,
 * ?include-unapproved) so a preview can be shared; when they drift from the
 * generated document an "Out of date" marker offers to regenerate.
 */
export default function FilterBar({
  params,
  frameworksText,
  onParam,
  stale,
  generating,
  onRegenerate,
  frameworksRef,
}: {
  params: IxbrlParams
  frameworksText: string
  onParam: (key: 'year' | 'frameworks' | 'include-unapproved', value: string | null) => void
  stale: boolean
  generating: boolean
  onRegenerate: () => void
  frameworksRef: RefObject<HTMLInputElement>
}) {
  const { t } = useTranslation()
  return (
    <form
      className="flex flex-wrap items-start gap-x-4 gap-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onRegenerate()
      }}
    >
      <Field label={t('ixbrl.filters.year')} className="w-28">
        <input
          type="number"
          inputMode="numeric"
          min={1990}
          max={2100}
          value={params.year}
          onChange={(e) => onParam('year', e.target.value)}
          className={`${controlClass({ size: 'sm' })} tabular-nums`}
        />
      </Field>
      <Field
        label={t('ixbrl.filters.frameworks')}
        hint={t('ixbrl.filters.frameworksHint')}
        className="min-w-[240px] flex-1 sm:max-w-[420px]"
      >
        <input
          ref={frameworksRef}
          value={frameworksText}
          onChange={(e) => onParam('frameworks', e.target.value)}
          placeholder="csrd-e1,csrd-e2,issb-s2"
          spellCheck={false}
          className={`${controlClass({ size: 'sm' })} font-mono`}
        />
      </Field>
      <label className="mt-[26px] inline-flex h-8 cursor-pointer items-center gap-2 whitespace-nowrap text-small text-[var(--text-secondary)]">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--color-brand)]"
          checked={params.includeUnapproved}
          onChange={(e) => onParam('include-unapproved', e.target.checked ? '1' : null)}
        />
        {t('ixbrl.filters.includeUnapproved')}
      </label>
      {stale && (
        <div className="mt-[26px] flex h-8 items-center gap-2" role="status">
          <StatusPill tone="warning" dot>
            {t('ixbrl.stale.pill')}
          </StatusPill>
          <Button type="submit" size="sm" variant="secondary" loading={generating} disabled={generating}>
            {t('ixbrl.actions.regenerate')}
          </Button>
        </div>
      )}
    </form>
  )
}
