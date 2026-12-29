import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Button } from './Button'
import s from './Page.module.css'

export function Dialog({ title, close, children, busy }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const label = useId()
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return <dialog ref={ref} className={s.dialog} aria-labelledby={label}
    onCancel={e => { e.preventDefault(); if (!busy) close() }}>
    <div className={s.panel}>
      <div className={s.heading}>
        <h2 id={label}>{title}</h2>
        <Button variant="secondary" disabled={busy} onClick={close}>닫기</Button>
      </div>
      {children}
    </div>
  </dialog>
}
