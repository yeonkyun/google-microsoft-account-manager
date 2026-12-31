import type { ComponentPropsWithRef } from 'react'
import styles from './Controls.module.css'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'soft' | 'danger'
  size?: 'small' | 'medium' | 'large'
  loading?: boolean
}

export function Button({
  variant = 'primary', size = 'medium', loading = false, disabled, type = 'button', className, children, ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
    >
      {children}
    </button>
  )
}
