import { useId, useLayoutEffect, useRef, useState } from 'react'
import { PageTitle } from './PageTitle'
import styles from './Help.module.css'
import s from './Page.module.css'

export function Help({label,children}:{label:string;children:string}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const [mode, set] = useState<'hover'|'focus'|'pinned'>()
  const open = !!mode

  useLayoutEffect(() => {
    const button = trigger.current
    const bubble = tip.current
    if (!open || !button || !bubble) return
    const place = () => {
      const rect = button.getBoundingClientRect()
      const left = rect.left + (rect.width - bubble.offsetWidth) / 2
      bubble.style.left = `${Math.max(12,Math.min(left,document.documentElement.clientWidth - bubble.offsetWidth - 12))}px`
      bubble.style.top = `${rect.bottom + bubble.offsetHeight + 12 <= window.innerHeight ? rect.bottom : Math.max(12,rect.top - bubble.offsetHeight)}px`
    }
    const dismiss = (event:PointerEvent) => {
      if (!button.parentElement?.contains(event.target as Node)) set(undefined)
    }
    const closeOnEscape = (event:KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        set(undefined)
      }
    }
    place()
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('keydown',closeOnEscape,true)
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
    return () => {
      document.removeEventListener('pointerdown',dismiss)
      document.removeEventListener('keydown',closeOnEscape,true)
      window.removeEventListener('resize',place)
      window.removeEventListener('scroll',place,true)
    }
  },[open])

  return <span className={styles.help}
    onPointerEnter={e => { if (e.pointerType === 'mouse' && !open) set('hover') }}
    onPointerLeave={() => { if (mode === 'hover') set(undefined) }}>
    <button type="button" ref={trigger} aria-label={`${label} 도움말`} aria-describedby={id}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) set('focus') }}
      onBlur={() => set(undefined)} onClick={() => set(mode === 'pinned' ? undefined:'pinned')}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="10" cy="10" r="8" />
        <path d="M7.6 7.5a2.4 2.4 0 1 1 3.85 1.93C10.5 10.1 10 10.45 10 11.5M10 14.1v.1" />
      </svg>
    </button>
    <span ref={tip} id={id} role="tooltip" hidden={!open}>{children}</span>
  </span>
}

export function HelpHeading({title,children,level}:{title:string;children:string;level?:'h1'|'h2'}) {
  const Heading = level==='h1' ? PageTitle : 'h2'
  return <div className={s.withHelp}><Heading>{title}</Heading><Help label={title}>{children}</Help></div>
}
