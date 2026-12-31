import { Fragment } from 'react'
import { Button } from './Button'
import next from './icons/next.svg'
import previous from './icons/previous.svg'
import styles from './TablePagination.module.css'

type PaginationProps<Id> = {
  page: number
  size: number
  totalElements: number
  onPageChange: (page: number) => void
  selection?: {
    pageIds: readonly Id[]
    allIds?: readonly Id[]
    add: (ids: readonly Id[]) => void
  }
}

export function TablePagination<Id extends string | number>({
  page, size, totalElements, onPageChange, selection,
}: PaginationProps<Id>) {
  if (totalElements === 0) return null
  const count = Math.ceil(totalElements / size)
  const first = Math.max(1, Math.min(page - 1, count - 2))
  const pages = count <= 5
    ? Array.from({ length: count }, (_, i) => i + 1)
    : [...new Set([1, first, first + 1, first + 2, count])]
  const all = selection?.allIds

  return (
    <div className={styles.footer}>
      <span aria-live="polite">
        {totalElements}개 중 {(page - 1) * size + 1}–{Math.min(page * size, totalElements)}개
      </span>
      {selection && (
        <>
          <Button size="small" variant="secondary" disabled={!selection.pageIds.length}
            onClick={() => selection.add(selection.pageIds)}>
            이 페이지 선택 ({selection.pageIds.length}개)
          </Button>
          {all && count > 1 && (
            <Button size="small" variant="secondary" disabled={!all.length} onClick={() => selection.add(all)}>
              검색 결과 전체 선택 ({all.length}개)
            </Button>
          )}
        </>
      )}
      {count > 1 && (
        <nav aria-label="페이지 이동">
          <Button size="small" variant="secondary" aria-label="이전 페이지" disabled={page === 1}
            onClick={() => onPageChange(page - 1)}><img src={previous} alt="" /></Button>
          <div className={styles.pages}>
            {pages.map((number, i) => (
              <Fragment key={number}>
                {i > 0 && number - pages[i - 1] > 1 && <span aria-hidden="true">…</span>}
                <Button size="small" variant={number === page ? 'soft' : 'secondary'} aria-label={`페이지 ${number}`}
                  aria-current={number === page ? 'page' : undefined}
                  onClick={() => { if (number !== page) onPageChange(number) }}>
                  {number}
                </Button>
              </Fragment>
            ))}
          </div>
          <span className={styles.position}>{page} / {count}</span>
          <Button size="small" variant="secondary" aria-label="다음 페이지" disabled={page === count}
            onClick={() => onPageChange(page + 1)}><img src={next} alt="" /></Button>
        </nav>
      )}
    </div>
  )
}
