import { forwardRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowBigUp, Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import AuthField from './AuthField'

type PasswordFieldProps = Omit<ComponentProps<typeof AuthField>, 'type' | 'inset'>

/**
 * A password input with the two courtesies people expect: a control to show
 * what was typed, and a notice when Caps Lock is on. The notice is tied to the
 * input (aria-describedby) and announced politely.
 */
const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { id, onKeyDown, onKeyUp, onBlur, ...rest },
  ref,
) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const capsId = `${id}-caps`
  const track = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') setCaps(e.getModifierState('CapsLock'))
  }
  const describedBy = [rest['aria-describedby'], caps ? capsId : null].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <AuthField
        ref={ref}
        id={id}
        {...rest}
        type={shown ? 'text' : 'password'}
        aria-describedby={describedBy}
        onKeyDown={(e) => {
          track(e)
          onKeyDown?.(e)
        }}
        onKeyUp={(e) => {
          track(e)
          onKeyUp?.(e)
        }}
        onBlur={(e) => {
          setCaps(false)
          onBlur?.(e)
        }}
        inset={
          <IconButton
            size="sm"
            onClick={() => setShown((s) => !s)}
            aria-pressed={shown}
            aria-controls={id}
            label={shown ? t('auth.password.hideTyped') : t('auth.password.showTyped')}
            icon={shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          />
        }
      />
      <div aria-live="polite">
        <AnimatePresence initial={false}>
          {caps && (
            <motion.div key="caps" {...collapseMotion}>
              <p
                id={capsId}
                data-testid="caps-lock-hint"
                className="flex items-center gap-1.5 pt-1.5 text-caption text-[var(--status-warning)]"
              >
                <ArrowBigUp className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                {t('auth.password.capsLock')}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
})

export default PasswordField
