import s from './Page.module.css'
import styles from './Skeleton.module.css'

export function Skeleton({ width = '100%', height = 12 }: { width?: number | string; height?: number }) {
  return <span className={styles.bar} aria-hidden="true" style={{ width, height }} />
}

export function LoadingStatus({ children }: { children: string }) {
  return <span className={s.srOnly} role="status">{children}</span>
}
