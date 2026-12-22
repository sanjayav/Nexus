import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ExternalLink, Save, ShieldCheck } from 'lucide-react'
import type { PcafAssetCalculator } from '../../../calculators/pcaf'
import { errorMessage } from '../../../lib/http/client'
import { Button, StatusPill, notify } from '../../../ui'
import { Callout, ResultLedger } from '../../../components/factors'
import type { PcafAssetClass } from '../api'
import { useCreatePcafAsset, usePcafVerify } from '../queries'
import { dqTone, usePcafFormat } from './format'
import { localisePcafMessage, pcafCalculatorDescription } from './messages'
import {
  clearInputs,
  computeLocally,
  loadInputs,
  storeInputs,
  toAssetBody,
  toTyped,
  validateAsset,
  type AssetInputs,
} from './assetInputs'
import AssetField from './AssetField'

/**
 * One PCAF asset: the asset class's declared inputs, a live result computed
 * in the browser on every keystroke, an optional server re-check, and Save
 * (POST /api/pcaf/assets). Inputs survive a reload until the asset is saved.
 */
export default function AssetCalculator({
  calculator,
  reportingYear,
  onSaved,
}: {
  calculator: PcafAssetCalculator
  reportingYear: number
  onSaved?: () => void
}) {
  const { t } = useTranslation()
  const { f } = usePcafFormat()
  const verify = usePcafVerify()
  const create = useCreatePcafAsset()
  const [inputs, setInputs] = useState<AssetInputs>(() => loadInputs(calculator))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const ac: PcafAssetClass = calculator.assetClass

  useEffect(() => {
    storeInputs(calculator.id, inputs)
  }, [inputs, calculator.id])

  const clientResult = useMemo(() => computeLocally(calculator, inputs), [calculator, inputs])
  const result = verify.data ?? clientResult

  const setField = (key: string, v: string | boolean) => {
    setInputs((prev) => ({ ...prev, [key]: v }))
    verify.reset()
    if (key in fieldErrors) setFieldErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)))
  }

  const runServer = () => {
    verify.mutate(
      { assetClass: ac, inputs: toTyped(inputs, false), reportingYear },
      { onSuccess: () => notify.success(t('pcaf.calculator.verified')) },
    )
  }

  const save = () => {
    const errs = validateAsset(inputs)
    const messages: Record<string, string> = {}
    if (errs.counterpartyName) messages.counterpartyName = t('pcaf.calculator.counterpartyRequired')
    if (errs.outstandingAmount) messages.outstandingAmount = t('pcaf.calculator.outstandingRequired')
    setFieldErrors(messages)
    if (Object.keys(messages).length) {
      requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    create.mutate(toAssetBody(inputs, ac, clientResult, reportingYear), {
      onSuccess: () => {
        clearInputs(calculator.id)
        onSaved?.()
      },
    })
  }

  const tons = (v: number | undefined) => f.exact(v ?? 0, 'tCO2e', { precision: 2 })
  const failure = verify.error ?? create.error

  return (
    <div ref={rootRef} className="space-y-5">
      <header>
        <p className="text-small text-[var(--text-secondary)]">{pcafCalculatorDescription(t, calculator)}</p>
        <a
          href={calculator.methodologyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 min-h-[32px] text-caption font-medium text-[var(--color-brand)] hover:underline"
        >
          {t('pcaf.calculator.methodology')} <ExternalLink className="w-3 h-3" aria-hidden />
        </a>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
        {calculator.inputs.map((field) => (
          <AssetField
            key={field.key}
            field={field}
            assetClass={ac}
            value={inputs[field.key]}
            error={fieldErrors[field.key]}
            onChange={(v) => setField(field.key, v)}
          />
        ))}
      </div>

      <ResultLedger
        label={t('pcaf.calculator.result.totalFinanced')}
        value={result.financedTotal}
        format={(n) => f.exact(n, null, { precision: 2 })}
        unit="tCO₂e"
        status={
          <span className="flex items-center gap-1.5">
            {verify.data && (
              <StatusPill tone="info" size="sm" icon={<ShieldCheck />}>
                {t('pcaf.calculator.serverVerified')}
              </StatusPill>
            )}
            <StatusPill tone={dqTone(result.dataQualityScore)} size="sm">
              {t('pcaf.calculator.result.dqValue', { score: result.dataQualityScore })}
            </StatusPill>
          </span>
        }
        rows={[
          {
            label: t('pcaf.calculator.result.attributionFactor'),
            value: f.number(result.attributionFactor, { precision: 6 }),
            strong: true,
          },
          { label: t('pcaf.calculator.result.financedS1'), value: tons(result.financedScope1) },
          { label: t('pcaf.calculator.result.financedS2'), value: tons(result.financedScope2) },
          { label: t('pcaf.calculator.result.financedS3'), value: tons(result.financedScope3) },
        ]}
        footnote={
          <>
            <span className="font-medium text-[var(--text-secondary)]">{t('pcaf.calculator.result.rationale')}</span>{' '}
            {localisePcafMessage(t, result.rationale)}
          </>
        }
      />

      {result.warnings.length > 0 && (
        <Callout tone="warning" title={t('pcaf.calculator.warnings')}>
          <ul className="list-disc pl-5 space-y-0.5">
            {result.warnings.map((w, i) => (
              <li key={i}>{localisePcafMessage(t, w)}</li>
            ))}
          </ul>
        </Callout>
      )}

      {failure != null && <Callout tone="danger">{errorMessage(failure)}</Callout>}
      {Object.keys(fieldErrors).length > 0 && (
        <p role="alert" className="sr-only">
          {t('calculators.form.fixFields')}
        </p>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
        <Button
          variant="secondary"
          size="lg"
          onClick={runServer}
          loading={verify.isPending}
          icon={<ShieldCheck className="w-4 h-4" />}
        >
          {t('pcaf.calculator.verifyServer')}
        </Button>
        <Button
          size="lg"
          onClick={save}
          loading={create.isPending}
          icon={create.isSuccess ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
        >
          {create.isSuccess ? t('pcaf.calculator.saved') : t('pcaf.calculator.saveAsset')}
        </Button>
      </div>
    </div>
  )
}
