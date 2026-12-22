import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Calculator, Save } from 'lucide-react'
import type { Scope3Calculator, Scope3MethodResult } from '../../../calculators/scope3'
import { localizeScope3 } from '../../../calculators/labels'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import { useOrgMarket } from '../../../lib/queries'
import { Button, Tooltip, notify } from '../../../ui'
import { crossfadeVariants } from '../../../ui/motion'
import { Callout, FALLBACK_SOURCE, PreferredFactorInline } from '../../../components/factors'
import { useScope3Compute } from '../queries'
import { GRID_CATEGORIES, bareName, resolvedValues, validateInputs, withoutKey, type FieldErrors } from './form'
import MethodPicker from './MethodPicker'
import MethodInputs from './MethodInputs'
import Scope3Result, { ResultPlaceholder } from './Scope3Result'
import SaveActivitySheet from './SaveActivitySheet'
import VendorAiMatcher from './VendorAiMatcher'

/**
 * One Scope 3 category: method → inputs on the left, result → factor
 * provenance on the right. Mounted with `key={calculator.id}` so switching
 * category starts clean.
 */
export default function CalculatorPanel({ calculator }: { calculator: Scope3Calculator }) {
  const { t } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const market = useOrgMarket()
  const compute = useScope3Compute()
  // Display copy is localised; the original calculator/method are what get persisted.
  const lc = localizeScope3(t, calculator)
  const [methodId, setMethodId] = useState(calculator.methods[0]?.id ?? '')
  const method = calculator.methods.find((m) => m.id === methodId) ?? calculator.methods[0]
  const lm = lc.methods.find((m) => m.id === method.id)
  const [values, setValues] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<FieldErrors>({})
  const [result, setResult] = useState<Scope3MethodResult | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const placeholderEf = result?.ef_used?.source === FALLBACK_SOURCE

  const run = () => {
    const errs = validateInputs(method, values, t)
    setErrors(errs)
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setSavedId(null)
    compute.mutate(
      { method, values: resolvedValues(method, values) },
      { onSuccess: setResult, onError: () => setResult(null) },
    )
  }

  const reset = () => {
    setErrors({})
    setResult(null)
    setSavedId(null)
    compute.reset()
  }

  const onMethodChange = (id: string) => {
    setMethodId(id)
    setValues({})
    reset()
  }

  const setValue = (key: string, v: string) => {
    setValues((prev) => ({ ...prev, [key]: v }))
    setErrors((e) => withoutKey(e, key))
  }

  const saveButton = (
    <Button
      variant="secondary"
      size="lg"
      icon={<Save className="w-4 h-4" />}
      onClick={() => setSaveOpen(true)}
      disabled={placeholderEf}
    >
      {t('scope3.page.saveToActivity')}
    </Button>
  )

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] items-start">
      <section className="surface-paper min-w-0" aria-labelledby="scope3-calc-title">
        <header className="px-5 pt-5 pb-4 sm:px-6 border-b border-[var(--border-subtle)]">
          <div className="text-caption text-[var(--text-tertiary)]">
            {t('scope3.page.catLabel', { n: calculator.category })} · {bareName(lc.shortName)}
          </div>
          <h2 id="scope3-calc-title" className="type-h2 text-[var(--text-primary)] mt-0.5">
            {lc.name}
          </h2>
          <p className="text-small text-[var(--text-secondary)] mt-1 max-w-[65ch]">{lc.description}</p>
        </header>

        <div className="px-5 py-5 sm:px-6 space-y-6">
          <MethodPicker methods={lc.methods} value={method.id} onChange={onMethodChange} />
          {lm?.notes && <p className="-mt-3 text-caption text-[var(--text-tertiary)] max-w-[65ch]">{lm.notes}</p>}

          {GRID_CATEGORIES.has(calculator.category) && !market.loading && (
            <div className="rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-4 py-3">
              <PreferredFactorInline
                isCn={market.isCn}
                onUse={
                  method.inputs.some((i) => i.key === 'grid_ef')
                    ? (row) => {
                        setValue('grid_ef', String(Number(row.co2e_per_unit)))
                        notify.success(t('scope3.page.gridEfApplied', { value: f.exact(row.co2e_per_unit, row.unit) }))
                      }
                    : undefined
                }
              />
            </div>
          )}

          {lm && <MethodInputs method={lm} values={values} errors={errors} onChange={setValue} onSubmit={run} />}

          {method.id === 'spend_based' && (
            <VendorAiMatcher calculator={calculator} values={values} onChange={setValues} />
          )}
        </div>

        <footer className="px-5 py-4 sm:px-6 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] rounded-b-[var(--radius-xl)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <span className="text-caption text-[var(--text-tertiary)] min-w-0">
            {result ? t('scope3.page.saveHint') : t('scope3.page.computeHint')}
          </span>
          <div className="flex items-center gap-2 flex-shrink-0 [&>*]:flex-1 sm:[&>*]:flex-initial">
            {result &&
              (placeholderEf ? (
                <Tooltip content={t('scope3.page.placeholderBlocked')}>
                  <span>{saveButton}</span>
                </Tooltip>
              ) : (
                saveButton
              ))}
            <Button size="lg" onClick={run} loading={compute.isPending} icon={<Calculator className="w-4 h-4" />}>
              {t('scope3.page.compute')}
            </Button>
          </div>
        </footer>
      </section>

      {Object.keys(errors).length > 0 && (
        <p role="alert" className="sr-only">
          {t('calculators.form.fixFields')}
        </p>
      )}
      <div className="space-y-3 xl:sticky xl:top-4 min-w-0">
        {compute.error != null && (
          <Callout tone="danger" title={t('scope3.page.computeFailed')}>
            {errorMessage(compute.error)}
          </Callout>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={result ? 'result' : 'empty'}
            variants={crossfadeVariants}
            initial="initial"
            animate="enter"
            exit="exit"
          >
            {result ? (
              <Scope3Result result={result} saved={savedId != null} onOpenData={() => navigate('/data/spreadsheet')} />
            ) : (
              <ResultPlaceholder />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {result && (
        <SaveActivitySheet
          open={saveOpen}
          onOpenChange={setSaveOpen}
          calculator={calculator}
          method={method}
          values={resolvedValues(method, values)}
          result={result}
          onSaved={setSavedId}
        />
      )}
    </div>
  )
}
