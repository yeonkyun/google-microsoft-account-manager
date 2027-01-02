import { createContext, type ReactNode, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react'
import { Alert, ToastScope } from './Alert'
import { Button } from './Button'
import s from './Page.module.css'

const Dismiss = createContext<(() => void) | null>(null)

export function DialogActions({children}:{children?:ReactNode}) {
  const dismiss = useContext(Dismiss)
  if (!dismiss) return null
  return <div className={s.dialogActions}>
    <Button variant="secondary" onClick={dismiss}>{children ? '취소':'닫기'}</Button>
    {children}
  </div>
}

export function Dialog({ title, close, children, busy, recovery }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean
  recovery?: { repeat: () => Promise<void>; leave: () => void }
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const repeat = useRef<HTMLButtonElement>(null)
  const label = useId()
  const interrupted = !!recovery
  useEffect(() => {
    if (!interrupted) return
    if (ref.current) ref.current.scrollTop = 0
    repeat.current?.focus()
  }, [interrupted])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.toggleAttribute('data-gutter',window.innerWidth > document.documentElement.clientWidth)
    el.showModal()
    return () => el.close()
  }, [])
  function dismiss() {
    if (busy) return
    recovery?.leave()
    close()
  }
  return <dialog ref={ref} className={s.dialog} aria-labelledby={label} data-recovery={interrupted || undefined}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); dismiss() }}>
    <ToastScope><div className={s.panel}>
      <div className={s.dialogTitle}>
        <h2 id={label}>{title}</h2>
        <button type="button" aria-label="창 닫기" disabled={busy} onClick={dismiss}>
          <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {recovery && <>
        <Alert className={s.note}>저장 결과를 확인하지 못했습니다. 재시도하면 처음 보낸 내용으로 다시 확인합니다. 창을 닫으면 새로 등록하기 전에 내역을 확인하세요.</Alert>
        <div className={s.dialogActions}>
          <Button variant="secondary" disabled={busy} onClick={dismiss}>닫고 내역 새로고침</Button>
          <Button ref={repeat} loading={busy} onClick={recovery.repeat}>같은 요청 재시도</Button>
        </div>
      </>}
      <fieldset className={s.dialogFields} disabled={busy || interrupted} aria-labelledby={label}>
        <Dismiss value={interrupted ? null : dismiss}>{children}</Dismiss>
      </fieldset>
    </div></ToastScope>
  </dialog>
}
