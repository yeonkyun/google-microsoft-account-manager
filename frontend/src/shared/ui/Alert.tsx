// Lucian UX/UI Prompt #070 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#070
import { type ComponentProps, createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import s from './Alert.module.css'
import { Button } from './Button'

const Notify = createContext<((message:string) => () => void) | null>(null)

// 스크린 리더는 원래 위치의 오류만 한 번 읽는다.
export function Alert({children,as:Tag='p',...props}: {
  children?:string; as?:'p'|'span'|'h1'; id?:string; className?:string
}) {
  const notify = useContext(Notify)
  useEffect(() => {
    if (children && notify) return notify(children)
  }, [children,notify])
  if (Tag === 'h1') return <h1 aria-live="assertive">{children}</h1>
  return <Tag role="alert" {...props}>{children}</Tag>
}

export function Retry({message,...props}:{message:string} & ComponentProps<typeof Button>) {
  return <div className={s.retry}>
    <Alert as="span">{message}</Alert>
    <Button {...props} />
  </div>
}

export function ToastScope({children}:{children:ReactNode}) {
  const [items,setItems] = useState<string[]>([])
  const dismiss = useCallback((message:string) => {
    setItems(list => list.filter(item => item !== message))
  },[])
  const notify = useCallback((message:string) => {
    setItems(list => [message,...list.filter(item => item !== message)].slice(0,3))
    return () => dismiss(message)
  },[dismiss])

  return <Notify value={notify}>
    {children}
    {items.length > 0 && <section className={s.stack} aria-label="오류 알림">
      {items.map(message => <Toast key={message} message={message} close={() => dismiss(message)} />)}
    </section>}
  </Notify>
}

function Toast({message,close}:{message:string; close:() => void}) {
  const start = useRef(0)
  return <div className={s.item}>
    <div className={s.card}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return
        start.current = e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.style.translate = `${e.clientX-start.current}px`
      }}
      onLostPointerCapture={e => { e.currentTarget.style.translate = '' }}
      onPointerUp={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId) && Math.abs(e.clientX-start.current) >= 80) close()
      }}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="var(--orbit-rose)" />
        <path d="M12 6.5v6m0 4v.25" stroke="var(--orbit-red)" strokeLinecap="round" strokeWidth="2.25" />
      </svg>
      <span aria-hidden="true" className={s.copy} data-message={message.split(/(?<=[.!?])\s/,1)[0]} />
      <button type="button" aria-label="오류 알림 닫기" onClick={close}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <span aria-hidden="true" className={s.timer} onAnimationEnd={close} />
    </div>
  </div>
}
