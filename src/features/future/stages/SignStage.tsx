import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import { ASSURANCE_IDS, FINGERPRINT, SIGN_CHAIN } from '../mock'
import { Group, Reveal, Tick } from '../parts'
import { useStage } from '../stage'
import { signedAt } from './format'

/**
 * Sign: the approval chain completes one person at a time, the assurance file
 * is checked for readiness, and the frozen content gets its fingerprint.
 */
export default function SignStage() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const { beat, config, totals } = useStage()

  return (
    <div className="grid gap-x-10 gap-y-7 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Reveal at={0}>
        <Group label={t('future.sign.chain')}>
          <ol data-testid="future-chain">
            {SIGN_CHAIN.map((link, i) => {
              const signed = beat >= i
              return (
                <li key={link.step} data-signed={signed} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < SIGN_CHAIN.length - 1 && (
                    <span
                      aria-hidden
                      className={`absolute bottom-0 left-[9.5px] top-6 w-px transition-colors duration-base ${
                        beat > i ? 'bg-[var(--color-accent)]' : 'bg-[var(--border-default)]'
                      }`}
                    />
                  )}
                  <Tick on={signed} size={20} className="relative mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-small">
                      <span className="font-medium text-[var(--text-primary)]">
                        {t(`future.sign.step.${link.step}`)}
                      </span>
                      <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
                        {signed ? signedAt(config.year + 1, link.at, i18n.language) : t('future.sign.pending')}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-small text-[var(--text-secondary)]">
                      {t(`future.mock.people.${link.person}.name`)}
                      <span className="text-[var(--text-tertiary)]">
                        {' · '}
                        {t(`future.mock.people.${link.person}.role`)}
                      </span>
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </Group>
      </Reveal>

      <div className="space-y-7">
        <Reveal at={4}>
          <Group label={t('future.sign.assurance')}>
            <ul className="space-y-2.5 text-small">
              {ASSURANCE_IDS.map((id, i) => (
                <li key={id} className="flex items-start gap-2.5">
                  <Tick on={beat >= 4} delay={0.3 + i * 0.28} className="mt-0.5" />
                  <span className="text-[var(--text-primary)]">
                    {t(`future.sign.assuranceItem.${id}`, { n: f.number(totals.values, { precision: 0 }) })}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-small font-medium text-[var(--text-primary)]">{t('future.sign.assuranceReady')}</p>
          </Group>
        </Reveal>

        <Reveal at={5}>
          <Group
            label={t('future.sign.fingerprint')}
            aside={
              <span className="inline-flex items-center gap-1.5">
                <Lock aria-hidden className="h-3 w-3" strokeWidth={2} />
                {t('future.sign.frozen')}
              </span>
            }
          >
            <div className="rounded-control border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2.5">
              <p className="text-[11px] leading-4 text-[var(--text-tertiary)]">{t('future.sign.algorithm')}</p>
              <Settle value={FINGERPRINT} active={beat >= 5} />
            </div>
            <p className="mt-2.5 text-small text-[var(--text-secondary)]">{t('future.sign.fingerprintBody')}</p>
          </Group>
        </Reveal>
      </div>
    </div>
  )
}

const HEX = '0123456789abcdef'
const SETTLE_STEP_MS = 36
const SETTLE_CHARS = 3

/** A value that settles left to right out of noise, the way a hash appears as it is computed. */
function Settle({ value, active }: { value: string; active: boolean }) {
  const { instant, playing, settled: stepping } = useStage()
  const whole = instant || stepping
  const [fixed, setFixed] = useState(0)
  const [, setFrame] = useState(0)

  useEffect(() => {
    if (!active) setFixed(0)
    else if (whole) setFixed(value.length)
  }, [active, whole, value.length])

  const settled = !active || whole || fixed >= value.length
  useEffect(() => {
    if (settled || !playing) return
    const id = window.setInterval(() => {
      setFixed((n) => Math.min(value.length, n + SETTLE_CHARS))
      setFrame((n) => n + 1)
    }, SETTLE_STEP_MS)
    return () => window.clearInterval(id)
  }, [settled, playing, value.length])

  const noise = settled
    ? ''
    : Array.from({ length: value.length - fixed }, () => HEX[Math.floor(Math.random() * HEX.length)]).join('')
  return (
    <p
      className="mt-0.5 break-all font-mono text-small leading-5 text-[var(--text-primary)]"
      data-testid="future-fingerprint"
    >
      <span aria-hidden>
        {settled ? value : value.slice(0, fixed)}
        <span className="text-[var(--text-tertiary)]">{noise}</span>
      </span>
      <span className="sr-only">{value}</span>
    </p>
  )
}
