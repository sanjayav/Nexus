/**
 * Button look shared by <Button> and <ButtonLink> (and anything else that must
 * read as a button, e.g. a file-picker label). One source of truth for the
 * variants and sizes documented in Button.tsx.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'brand' | 'link'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

export const buttonVariantStyles: Record<ButtonVariant, string> = {
  primary:
    'text-[var(--btn-primary-fg)] bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-bg-hover)] shadow-[var(--btn-primary-shadow)]',
  brand:
    'text-[var(--btn-brand-fg)] bg-[var(--btn-brand-bg)] hover:bg-[var(--btn-brand-bg-hover)] shadow-[var(--btn-brand-shadow)]',
  secondary:
    'bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-default)] shadow-[var(--btn-secondary-shadow)] ' +
    'hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]',
  outline:
    'bg-transparent text-[var(--text-secondary)] border border-[var(--border-default)] ' +
    'hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]',
  ghost: 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
  danger:
    'bg-[var(--status-danger-soft)] text-[var(--status-danger)] hover:bg-[var(--btn-danger-bg)] hover:text-[var(--btn-danger-fg)]',
  link: 'text-[var(--text-link)] hover:text-[var(--color-brand-strong)] underline-offset-4 hover:underline !h-auto !px-0',
}

export const buttonSizeStyles: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-caption gap-1 rounded-[var(--radius-sm)]',
  sm: 'h-8 px-3 text-small gap-1.5 rounded-[var(--radius-md)]',
  md: 'h-9 px-3.5 text-small gap-1.5 rounded-[var(--radius-md)]',
  lg: 'h-10 px-4 text-body gap-2 rounded-[var(--radius-md)]',
  xl: 'h-11 px-5 text-body gap-2 rounded-[var(--radius-lg)]',
}

/** Full class list for a button-looking element. */
export function buttonClass({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string } = {}): string {
  return [
    'relative inline-flex items-center justify-center font-[550] whitespace-nowrap select-none',
    'transition-[background-color,color,border-color,box-shadow,transform] duration-micro ease-out',
    'active:scale-[0.97] active:duration-[160ms]',
    'disabled:opacity-45 disabled:pointer-events-none aria-disabled:opacity-45 aria-disabled:pointer-events-none cursor-pointer',
    fullWidth ? 'w-full' : '',
    buttonVariantStyles[variant],
    buttonSizeStyles[size],
    className,
  ].join(' ')
}
