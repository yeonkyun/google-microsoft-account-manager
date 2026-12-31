import { Fragment, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { Alert } from './Alert'
import { PageTitle } from './PageTitle'
import { Link } from '../../app/links'
import { Button } from './Button'
import { Help } from './Help'
import { LoadingStatus, Skeleton } from './Skeleton'
import styles from './DataTable.module.css'
import s from './Page.module.css'
import closedIcon from './icons/row-closed.svg'
import openIcon from './icons/row-open.svg'
import nextIcon from './icons/metric-details.svg'

export type TableColumn<Row> = {
  header: string
  min: number
  max: number
  align?: 'center' | 'right'
  sort?: 'ascending' | 'descending'
  cell: (row: Row) => ReactNode
}

export type CardColumn<Row> = Pick<TableColumn<Row>, 'header' | 'cell'>

type RowChoiceProps = {
  label: string
  description?: ReactNode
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

type RowAction = {label:string; title?:string} & ({to:string; state?:unknown} | {onClick:() => void; disabled?:boolean})

function RowChevron({label,...action}:RowAction) {
  const icon = <img src={nextIcon} width="6" height="11" alt="" />
  return 'to' in action
    ? <Link className={styles.rowAction} aria-label={label} {...action}>{icon}</Link>
    : <button className={styles.rowAction} type="button" aria-label={label} {...action}
        onClickCapture={({currentTarget}) => {
          // 클릭한 버튼에 초점을 주지 않는 브라우저에서도 대화상자를 닫으면 이 행으로 돌아온다.
          if (currentTarget !== document.activeElement) currentTarget.focus({preventScroll:true})
        }}>{icon}</button>
}

type TableProps<Row extends { id: string | number }> = {
  title: string
  heading?: 'h1'|'h2'|'hidden'
  description?: ReactNode
  hint?: ReactNode
  help?: string
  actions?: ReactNode
  tools?: ReactNode
  filters?: ReactNode
  footer?: ReactNode
  columns: readonly TableColumn<Row>[]
  cardColumns?: readonly CardColumn<Row>[]
  rows: readonly Row[]
  details?: {
    label?: (row: Row) => string
    openId: Row['id'] | null
    onChange: (id: Row['id'] | null) => void
    render: (row: Row) => ReactNode
  }
  summary?: boolean
  loading?: boolean
  loadingRows?: number
  error?: { message: string; retry: () => void }
  emptyText?: string
  rowAction?: (row: Row) => RowAction | undefined
  rowState?: (row: Row) => 'selected' | 'excluded' | undefined
}

export function DataTable<Row extends { id: number | string }>({
  title, heading:Heading = 'h2', description, hint, help, actions, tools, filters, footer, columns, cardColumns, rows, summary, rowState, rowAction, details,
  loading, loadingRows, error, emptyText = '표시할 항목이 없습니다.',
}: TableProps<Row>) {
  const heading = useId()
  const detailId = `${heading}-details`
  const header = useRef<HTMLTableRowElement>(null)
  const [cards, setCards] = useState(false)
  const minWidth = columns.reduce((total, column) => total + column.min, 0)

  useLayoutEffect(() => {
    const row = header.current
    if (!row || !window.ResizeObserver) return
    const mobile = window.matchMedia('(max-width: 767px)')
    // 열 제목의 안쪽 여백을 뺀 실제 너비를 사용한다. 카드에서도 이 행은 측정할 수 있다.
    // 첫 프레임에도 카드 높이가 맞아야 목록으로 돌아올 때 스크롤이 잘리지 않는다.
    const css = getComputedStyle(row)
    let width = row.clientWidth - Number.parseFloat(css.paddingLeft) - Number.parseFloat(css.paddingRight)
    const update = () => setCards(mobile.matches || width < minWidth)
    update()
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width
      update()
      const active = document.activeElement
      if (active?.matches(`.${styles.rowAction}:focus-visible`) && active.closest('table') === row.closest('table')) {
        active.scrollIntoView({block:'nearest'})
      }
    })
    observer.observe(row)
    mobile.addEventListener('change', update)
    return () => {
      observer.disconnect()
      mobile.removeEventListener('change', update)
    }
  }, [minWidth])

  const condensed = cards && cardColumns
  const cells = condensed
    ? condensed.map(column => ({...column, style:undefined, sort:undefined}))
    : columns.map(({ min, max, align, ...column }) => ({
      ...column,
      style: cards ? undefined : { flexBasis: min, flexGrow: max-min, minWidth: min, maxWidth: max, textAlign: align },
    }))
  const rowCount = loadingRows ?? (cards ? condensed ? 6 : 3 : footer ? 10 : 5)
  const placeholders = loading ? Array.from({ length: rowCount }, (_, i) => i + 1) : []
  const caption = loading && description !== undefined ? <Skeleton width={124} /> : description
  const fields = filters && <div className={styles.filters}>{filters}</div>
  const ready = !loading && !error && rows.length > 0
  const isPage = Heading === 'h1'
  const info = help && <Help label={title}>{help}</Help>
  const Title = isPage ? PageTitle : 'h2'
  const label = Heading !== 'hidden' && <div className={s.withHelp}><Title id={heading}>{title}</Title>{!isPage && info}</div>
  const detailsText = (caption || hint) && <span>{caption} {hint}</span>
  const titleBar = label && (
    <header className={isPage ? s.heading : undefined}>
      {isPage ? label : <div>{label}{detailsText && <p>{detailsText}</p>}</div>}
      {actions}
    </header>
  )
  const panel = (
    <section className={styles.list} data-cards={cards || undefined} data-condensed={condensed ? true : undefined}
      data-summary={summary || undefined} data-expandable={details ? true : undefined}>
      {!isPage && titleBar}
      {Heading !== 'h2' && (detailsText || info) && <p className={s.listSummary}>{detailsText}{info}</p>}
      {tools ? <div className={styles.toolbar}>
        {fields}
        <div className={styles.tools}>{tools}</div>
      </div> : fields}
      {loading && <LoadingStatus>{`${title} 목록을 불러오는 중입니다.`}</LoadingStatus>}
      <table aria-labelledby={titleBar ? heading : undefined} aria-label={titleBar ? undefined : title}
        aria-busy={loading || undefined} data-navigable={rowAction ? true : undefined}>
        <thead>
          <tr ref={header}>
            {cells.map(({ header, style, sort }) => (
              <th key={header} style={style} scope="col" aria-sort={sort}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody aria-hidden={loading || undefined}>
          {placeholders.map(row =>
            <tr key={`pending-${row}`} data-state="loading" className={cards ? styles.card : undefined}>
              {cells.map(({ header, style }, index) => (
                <td key={header} style={style}>
                  {cards && <span>{header}</span>}
                  <div>
                    <Skeleton width={`${[56, 74, 48][(row + index) % 3]}%`} />
                    {condensed && index === 0 && <Skeleton width="48%" height={9} />}
                    {condensed && index === 0 && typeof footer === 'string' && <Skeleton width="82%" height={9} />}
                  </div>
                </td>
              ))}
            </tr>
          )}
          {ready && rows.map(row => {
            const open = details?.openId === row.id
            const action = rowAction?.(row)
            // 폭에 따라 마지막 열 이름이 바뀌어도 포커스된 행 동작은 같은 DOM에 둔다.
            const actionCell = action ? cells.length - 1 : -1
            return (
              <Fragment key={row.id}>
                <tr className={cards ? styles.card : undefined} data-state={open ? 'selected' : rowState?.(row)}>
                  {cells.map(({ header, style, cell }, index) => (
                    <td key={index === actionCell ? 'action' : `cell-${header}`} style={style}>
                      {details && index === 0 ? (
                        <button className={styles.disclosure} type="button" aria-label={condensed ? undefined : details.label?.(row)} aria-expanded={open}
                          aria-controls={open ? detailId : undefined}
                          onClick={() => details.onChange(open ? null : row.id)}>
                          <img src={open ? openIcon : closedIcon} alt="" />
                          <span>{cell(row)}</span>
                          {condensed && <span className={s.srOnly}>요약</span>}
                        </button>
                      ) : (
                        <>
                          {cards && <span aria-hidden="true">{header}</span>}
                          <div key={header}>{cell(row)}</div>
                        </>
                      )}
                      {action && index === actionCell && <RowChevron {...action} />}
                    </td>
                  ))}
                </tr>
                {open && <tr className={styles.detail}>
                  <td colSpan={cells.length} id={detailId}>{details.render(row)}</td>
                </tr>}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {loading && typeof footer === 'string' && <div className={styles.footnote}><Skeleton width={204} /></div>}
      {ready && (typeof footer === 'string' ? <div className={styles.footnote}>{footer}</div> : footer)}
      {!ready && !loading && (
        error
          ? <div className={styles.notice}>
              <Alert as="span">{error.message}</Alert><Button variant="secondary" onClick={error.retry}>다시 시도</Button>
            </div>
          : <div className={styles.notice} role="status">{emptyText}</div>
      )}
    </section>
  )
  return isPage ? <div className={s.page}>{titleBar}{panel}</div> : panel
}
