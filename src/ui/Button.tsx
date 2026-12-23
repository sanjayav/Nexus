import { ButtonHTMLAttributes, forwardRef } from 'react'
import { Loader2 } from 'lucide-react'
import { buttonClass, type ButtonSize as Size, type ButtonVariant as Variant } from './buttonStyles'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: React.ReactNode
  iconPosition?: 'left' | 'right'
  loading?: boolean
  fullWidth?: boolean
}

/*
 * Buttons — flat, quiet. Sizes: xs 24 · sm 28 · md 32 (default) · lg 36 · xl 44
 * (auth and other single-purpose forms).
 *   · primary   — jade fill, white label. The ONE primary action per view.
 *   · brand     — same as primary; kept so existing call sites need no change.
 *   · secondary — white with a hairline; most actions.
 *   · outline   — like secondary with no fill (toolbars on tinted wells).
 *   · ghost     — no chrome; tertiary actions and icon buttons.
 *   · danger    — soft red → solid red on hover. Destructive only.
 *   · link      — inline text action in the accent.
 *
 * No drop shadows. Colour changes in 120 ms; a press scales the button to
 * 0.97 and releases on the same curve (nothing under reduced motion).
 */
const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      icon,
      iconPosition = 'left',
      loading = false,
      fullWidth = false,
      children,
      className = '',
      disabled,
      ...props
    },
    ref,
  ) => {
    const isDisabled = disabled || loading
    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={buttonClass({ variant, size, fullWidth, className })}
        {...props}
      >
        {loading ? (
          <Loader2 className="animate-spin flex-shrink-0" style={{ width: '1em', height: '1em' }} />
        ) : (
          icon && iconPosition === 'left' && <span className="flex-shrink-0 inline-flex">{icon}</span>
        )}
        {children}
        {!loading && icon && iconPosition === 'right' && <span className="flex-shrink-0 inline-flex">{icon}</span>}
      </button>
    )
  },
)

Button.displayName = 'Button'
export default Button
