import type {ReactNode} from 'react'
import {Skeleton} from './Skeleton'
import styles from './MetricGroup.module.css'

type GroupProps = {label:string; children:ReactNode; loading?:boolean; className?:string}

export function MetricGroup({label,children,loading=false,className=''}:GroupProps) {
  return <section className={`${styles.group} ${className}`} aria-label={label} aria-busy={loading}>
    {children}
  </section>
}

type MetricProps = {
  label:string
  value:number|string
  unit?:string
  hint?:string
  loading?:boolean
  className?:string
}

export function Metric({label,value,unit,hint,loading,className}:MetricProps) {
  const length = String(value).length
  return <>
    {label}
    <strong className={className} style={length > 6 ? {fontSize:`clamp(14px, ${150/length}cqi, var(--metric-size))`} : undefined}>
      {loading ? <Skeleton width={56} height={22} /> : <>{value}{unit && <small>{unit}</small>}</>}
    </strong>
    {hint && <span className={styles.hint}>{loading ? <Skeleton width={104} /> : hint}</span>}
  </>
}
