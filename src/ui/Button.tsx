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
 * Buttons — quiet, tactile, Linear/Vercel-flavoured.
 *   · primary   — ink (paper-white in dark). The ONE primary action per view.
 *   · brand     — leaf green. Rare: brand moments (sign-in, "Request full platform").
 *   · secondary — white with a hairline; most actions.
 *   · outline   — like secondary with no fill (toolbars on tinted wells).
 *   · ghost     — no chrome; tertiary actions and icon buttons.
 *   · danger    — soft red → solid red on hover. Destructive only.
 *   · link      — inline text action in the brand green.
 *
 * Press: scale(0.97) over 160 ms. Colour: 120 ms. Never bounces.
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
