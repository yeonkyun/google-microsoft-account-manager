import { useContext } from 'react'
import { PageTitle, PageTrail } from './PageTitle'
import { Button } from './Button'
import s from './Page.module.css'
import styles from './Skeleton.module.css'

export function Skeleton({ width = '100%', height = 12 }: { width?: number | string; height?: number }) {
  return <span className={styles.bar} aria-hidden="true" style={{ width, height }} />
}

export function LoadingHeader({ title, actions }: { title: string; actions: string[] }) {
  return <div className={s.heading} aria-busy="true">
    <div><PageTitle>{title}</PageTitle></div>
    <LoadingStatus>{`${title} 정보를 불러오는 중입니다.`}</LoadingStatus>
    <div className={s.actions} aria-hidden="true">
      {actions.map(action => <Button variant="secondary" key={action} disabled>{action}</Button>)}
    </div>
  </div>
}

export function LoadingField({ label }: { label: string }) {
  return <div className={styles.field} aria-busy="true">{label}<Skeleton height={42} /></div>
}

export function LoadingPanel({title, labels, action}: {title: string; labels?: string[]; action?: string}) {
  return <section className={s.panel} aria-busy="true">
    <div className={s.heading}>
      <h2>{title}</h2>
      {action && <Button variant="secondary" disabled aria-hidden="true">{action}</Button>}
    </div>
    {labels ? <dl className={s.values}>{labels.map(label =>
      <div key={label}><dt>{label}</dt><dd><Skeleton width={146} /></dd></div>
    )}</dl> : <><Skeleton width="72%" /><Skeleton width="53%" /></>}
  </section>
}

export function LoadingContent({ children }: { children: string }) {
  const trail = useContext(PageTrail)
  return <div className={s.page}>
    <LoadingStatus>{children}</LoadingStatus>
    <div className={s.heading} aria-busy="true">
      {trail ? <PageTitle /> : <Skeleton width={148} height={28} />}<Skeleton width={88} height={40} />
    </div>
    <div className={s.panel} aria-hidden="true">
      <Skeleton width="44%" height={40} />
      {[92,83,96,78,86].map(width => <Skeleton key={width} width={`${width}%`} height={24} />)}
    </div>
  </div>
}

export function LoadingStatus({ children }: { children: string }) {
  return <span className={s.srOnly} role="status">{children}</span>
}
