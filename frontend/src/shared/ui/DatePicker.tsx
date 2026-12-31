// Lucian UX/UI Prompt #431 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#431
import { type ComponentPropsWithRef, type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import { day, shiftDay, shiftMonth } from '../dates'
import styles from './DatePicker.module.css'
import calendar from './icons/calendar.svg'

const weekdays = ['일','월','화','수','목','금','토']
const arrows:Record<string,number> = {ArrowRight:1, ArrowLeft:-1, ArrowDown:7, ArrowUp:-7}

export function DatePicker({label,...props}:{label:string} & ComponentPropsWithRef<'input'>) {
  const popover = useRef<HTMLDivElement>(null)
  const [input,set] = useState<HTMLInputElement | null>(null)
  const inactive = props.disabled || props.readOnly
  const id = `${props.id}-calendar`
  function open(e:KeyboardEvent<HTMLInputElement>) {
    props.onKeyDown?.(e)
    if (inactive || e.defaultPrevented) return
    if (e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) {
      e.preventDefault()
      popover.current?.showPopover()
    }
  }
  function close() {
    popover.current?.hidePopover()
    input?.focus({preventScroll:true})
  }
  return <div className={styles.field}>
    <input {...props} type="date" aria-haspopup="dialog" aria-keyshortcuts="Alt+ArrowDown Space" onKeyDown={open} />
    <button className={styles.open} type="button" tabIndex={-1} disabled={inactive}
      popoverTarget={id} aria-haspopup="dialog" aria-expanded={!!input}>
      <img src={calendar} width="16" height="16" alt={`${label} 달력 열기`} />
    </button>
    <div ref={popover} className={styles.calendar} popover="auto" id={id} role="dialog" aria-label="날짜 선택"
      onBeforeToggle={e => { if (e.newState === 'closed') set(null) }}
      onToggle={e => { if (e.newState === 'open') set(e.currentTarget.parentElement?.querySelector('input') ?? null) }}
      onBlur={e => {
        if (e.relatedTarget && e.relatedTarget !== e.currentTarget.previousElementSibling && !e.currentTarget.contains(e.relatedTarget)) {
          e.currentTarget.hidePopover()
        }
      }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}>
      {input && <Month input={input} close={close} />}
    </div>
  </div>
}

function Month({input,close}:{input:HTMLInputElement;close:()=>void}) {
  const today = day()
  const min = input.min || '0001-01-01'
  const max = input.max || '9999-12-31'
  const bound = (value:string) => value.startsWith('+') || value > max ? max : value < min ? min:value
  const [cursor,move] = useState(() => bound(input.value || today))
  const [selected,pick] = useState(input.value)
  const [direction,slide] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const dismissal = useRef<number>(undefined)
  const month = cursor.slice(0,7)
  const [year,m] = month.split('-').map(Number)
  const offset = new Date(`${month}-01`).getUTCDay()
  const count = new Date(Date.UTC(year,m,0)).getUTCDate()
  const index = selected.startsWith(month) ? Number(selected.slice(8))+offset-1 : -1

  useLayoutEffect(() => {
    const popup = grid.current?.parentElement
    if (!popup) return
    const place = (event?:Event) => {
      const r = input.getBoundingClientRect()
      const top = input.closest('[data-field]')?.getBoundingClientRect().top ?? r.top
      const below = window.innerHeight-r.bottom-16
      const room = Math.max(below,top-16)
      popup.style.setProperty('--room',`${room}px`)
      const space = document.documentElement.clientWidth-popup.offsetWidth
      const left = space < 96 ? space/2 : Math.min(r.left,space-8)
      const maxY = window.innerHeight-popup.offsetHeight-8
      const y = below >= popup.offsetHeight || below === room ? r.bottom+8:top-popup.offsetHeight-8
      popup.style.left = `${Math.max(8,left)}px`
      popup.style.top = `${Math.max(8,Math.min(y,maxY))}px`
      const active = document.activeElement
      if (event?.type === 'resize' && active && grid.current?.contains(active)) active.scrollIntoView({block:'nearest'})
    }
    place()
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
    return () => {
      window.clearTimeout(dismissal.current)
      window.removeEventListener('resize',place)
      window.removeEventListener('scroll',place,true)
    }
  },[input])
  useLayoutEffect(() => {
    const day = grid.current?.querySelector<HTMLButtonElement>(`[value="${cursor}"]`)
    day?.focus({preventScroll:true})
    day?.scrollIntoView({block:'nearest'})
  },[cursor])

  function commit(value:string,animate=false) {
    // 날짜를 직접 입력할 때와 동일한 폼과 React 변경 처리를 거친다.
    input.valueAsDate = value ? new Date(value) : null
    input.dispatchEvent(new Event('input',{bubbles:true}))
    if (animate && selected !== value && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      change(value,true)
      dismissal.current = window.setTimeout(close,320)
    } else close()
  }
  function change(value:string,preview=false) {
    window.clearTimeout(dismissal.current)
    const next = bound(value)
    slide(Math.sign(next.slice(0,7).localeCompare(month)))
    move(next)
    if (preview) pick(next)
    else pick(input.value)
  }
  function key(e:KeyboardEvent) {
    const delta = arrows[e.key]
    const monthShift = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1:0
    if (!delta && !monthShift) return
    e.preventDefault()
    e.stopPropagation()
    change(monthShift ? shiftMonth(cursor,monthShift) : shiftDay(cursor,delta),true)
  }
  return <>
    <div className={styles.header}>
      <strong aria-live="polite">{year}년 {m}월</strong>
      {[-1,1].map(step => <button type="button" key={step} aria-label={step < 0 ? '이전 달':'다음 달'}
        disabled={step < 0 ? month <= min.slice(0,7) : month >= max.slice(0,7)}
        onClick={() => change(shiftMonth(cursor,step))}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={step < 0 ? 'm15 6-6 6 6 6':'m9 6 6 6-6 6'} />
        </svg>
      </button>)}
    </div>
    <div className={styles.grid} ref={grid}>
      <div className={styles.week} aria-hidden="true">
        {weekdays.map(name => <span key={name}>{name}</span>)}
      </div>
      <fieldset className={styles.days} key={month} data-direction={direction} aria-label="날짜">
        {index >= 0 && <i aria-hidden="true" style={{left:`${(index%7+0.5)*100/7}%`,top:`${(Math.floor(index/7)+0.5)*100/6}%`}} />}
        {Array.from({length:count},(_,i) => {
          const n = i+1
          const value = `${month}-${String(n).padStart(2,'0')}`
          return <button type="button" key={value} value={value} style={i === 0 ? {gridColumn:offset+1}:undefined}
            tabIndex={cursor === value ? 0:-1} disabled={value < min || value > max} aria-pressed={value === selected}
            aria-current={value === today ? 'date':undefined} aria-label={`${year}년 ${m}월 ${n} 일 ${weekdays[(offset+i)%7]}요일`}
            onKeyDown={key} onClick={e => commit(value,e.detail > 0)}>{n}</button>
        })}
      </fieldset>
    </div>
    <div className={styles.footer}>
      {!input.required && <button type="button" disabled={!input.value} onClick={() => commit('')}>지우기</button>}
      <button type="button" disabled={today < min || today > max} onClick={() => commit(today)}>오늘</button>
    </div>
  </>
}
