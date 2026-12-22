import { useTranslation } from 'react-i18next'
import { Dialog } from '../../../ui'

/** Recipes for users who have not memorised HyperFormula's functions. `description` is an i18n key. */
const EXAMPLES: ReadonlyArray<{ formula: string; description: string }> = [
  { formula: '=SUM(D2:D5)', description: 'dataEntry.sheet.examples.sum' },
  { formula: '=AVERAGE(D2:D10)', description: 'dataEntry.sheet.examples.average' },
  { formula: '=COUNTIF(E2:E50, "approved")', description: 'dataEntry.sheet.examples.countif' },
  { formula: '=SUMIF(A2:A50, "305-1", D2:D50)', description: 'dataEntry.sheet.examples.sumif' },
  { formula: '=D5/D10*100', description: 'dataEntry.sheet.examples.percentage' },
  { formula: '=IF(D5>1000, "high", "ok")', description: 'dataEntry.sheet.examples.if' },
  { formula: '=ROUND(D5*0.4044, 2)', description: 'dataEntry.sheet.examples.round' },
  { formula: '=TODAY()', description: 'dataEntry.sheet.examples.today' },
]

export default function FormulaHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('dataEntry.sheet.formulaExamples')}
      description={t('dataEntry.sheet.formulaIntro')}
      size="lg"
    >
      <dl className="divide-y divide-[var(--border-subtle)]">
        {EXAMPLES.map((ex) => (
          <div
            key={ex.formula}
            className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
          >
            <dt>
              <code className="font-mono text-small text-[var(--text-primary)]">{ex.formula}</code>
            </dt>
            <dd className="text-small text-[var(--text-secondary)]">{t(ex.description)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-caption text-[var(--text-tertiary)]">{t('dataEntry.sheet.poweredBy')}</p>
    </Dialog>
  )
}
