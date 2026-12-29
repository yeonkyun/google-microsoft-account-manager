import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from './Button'
import styles from './DataTable.module.css'

export type TableColumn<Row> = {
  header: string
  min: number
  max: number
  align?: 'right'
  cell: (row: Row) => ReactNode
}

type RowChoiceProps = {
  label: string
  description?: string
  radioGroup?: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
}

export function RowChoice({ label, description, radioGroup, ...input }: RowChoiceProps) {
  return (
    <label className={styles.choice}>
      <input type={radioGroup ? 'radio' : 'checkbox'} name={radioGroup} {...input} />
      <span title={label}>{label}{description && <small>{description}</small>}</span>
    </label>
  )
}

type TableProps<Row> = {
  title: string
  description?: string
  actions?: ReactNode
  filters?: ReactNode
  footer?: ReactNode
  columns: readonly TableColumn<Row>[]
  rows: readonly Row[]
  summary?: boolean
  loading?: boolean
  error?: { message: string; retry: () => void }
  emptyText?: string
  rowState?: (row: Row) => 'selected' | 'excluded' | undefined
}

export function DataTable<Row extends { id: number | string }>({
  title, description, actions, filters, footer, columns, rows, summary, rowState,
  loading, error, emptyText = '표시할 항목이 없습니다.',
}: TableProps<Row>) {
  const heading = useId()
  const header = useRef<HTMLTableRowElement>(null)
  const [cards, setCards] = useState(false)
  const minWidth = columns.reduce((total, column) => total + column.min, 0)

  useLayoutEffect(() => {
    const row = header.current
    if (!row || !window.ResizeObserver) return
    const mobile = window.matchMedia('(max-width: 767px)')
    // 열 제목의 안쪽 여백을 뺀 실제 너비를 사용한다. 카드에서도 이 행은 측정할 수 있다.
    let width = 0
    const update = () => setCards(mobile.matches || width < minWidth)
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width
      update()
    })
    observer.observe(row)
    mobile.addEventListener('change', update)
    return () => {
      observer.disconnect()
      mobile.removeEventListener('change', update)
    }
  }, [minWidth])

  const cells = columns.map(({ min, max, align, ...column }) => ({
    ...column,
    style: cards ? undefined : { minWidth: min, maxWidth: max, textAlign: align },
  }))
  const ready = !loading && !error && rows.length > 0
  return (
    <section className={styles.list} data-cards={cards || undefined} data-summary={summary || undefined}>
      <header>
        <div>
          <h2 id={heading}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions}
      </header>
      {filters && <div className={styles.filters}>{filters}</div>}
      <table aria-labelledby={heading}>
        <thead>
          <tr ref={header}>
            {cells.map(({ header, style }) => <th key={header} style={style} scope="col">{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {ready && rows.map(row => (
            <tr key={row.id} data-state={rowState?.(row)}>
              {cells.map(({ header, style, cell }) => (
                <td key={header} style={style}>
                  {cards && <span aria-hidden="true">{header}</span>}
                  <div>{cell(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {ready && footer}
      {!ready && (
        !loading && error
          ? <div className={styles.notice} role="alert">
              {error.message}<Button variant="secondary" onClick={error.retry}>다시 시도</Button>
            </div>
          : <div className={styles.notice} role="status">{loading ? '목록을 불러오는 중입니다.' : emptyText}</div>
      )}
    </section>
  )
}
