import styles from './Controls.module.css'

type StatusBadgeProps = {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'selected'
  children: string
}

export function StatusBadge({ tone = 'neutral', children }: StatusBadgeProps) {
  return <span className={styles.badge} data-tone={tone}><span>{children}</span></span>
}
