import type { ComponentPropsWithRef } from 'react'
import styles from './Controls.module.css'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'soft' | 'danger'
  loading?: boolean
}

export function Button({
  variant = 'primary', loading = false, disabled, type = 'button', className, children, ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-variant={variant}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
    >
      {children}
    </button>
  )
}
