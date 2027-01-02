// Lucian UX/UI Prompt #431 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#431
import { type ComponentPropsWithRef, type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import { day, shiftDay, shiftMonth } from '../dates'
import styles from './DatePicker.module.css'
import calendar from './icons/calendar.svg'

const weekdays = ['일','월','화','수','목','금','토']
type Period = 'year'|'month'
type Choices = { unit:Period; first:number; focused:number }

function periodIndex(date:string,unit:Period) {
  const [year,month] = date.split('-').map(Number)
  return unit === 'year' ? year : year*12+month-1
}

const clampStartYear = (start:number) => Math.max(1,Math.min(9999-11,start))

export function DatePicker({label,...props}:{label:string} & ComponentPropsWithRef<'input'>) {
  const popover = useRef<HTMLDivElement>(null)
  const tabbing = useRef(false)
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
      onBlur={({currentTarget,relatedTarget}) => {
        // WebKit에서 버튼을 탭하면 초점이 dialog나 문서로 잠깐 옮겨 간다. Tab으로 벗어났을 때만 닫는다.
        if (!tabbing.current && (!relatedTarget || relatedTarget === currentTarget.closest('dialog'))) return
        tabbing.current = false
        if (currentTarget.contains(relatedTarget) || relatedTarget === currentTarget.previousElementSibling) return
        currentTarget.hidePopover()
      }}
      onKeyDown={e => {
        tabbing.current = e.key === 'Tab'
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
  const bound = (value:string) => value.startsWith('+') || value.length > 10 || value > max ? max : value < min ? min:value
  const [cursor,move] = useState(() => bound(input.value || today))
  const [selected,pick] = useState(input.value)
  const [direction,slide] = useState(0)
  const [choices,setChoices] = useState<Choices>()
  const focusValue = choices ? String(choices.focused) : cursor
  const unit = choices?.unit ?? 'month'
  const current = periodIndex(cursor,unit)
  const lower = periodIndex(min,unit)
  const upper = periodIndex(max,unit)
  const grid = useRef<HTMLDivElement>(null)
  const dismissal = useRef<number>(undefined)
  const month = cursor.slice(0,7)
  const [year,m] = month.split('-').map(Number)
  const edge = new Date(`${month}-01`)
  const offset = edge.getUTCDay()
  edge.setUTCMonth(m,0)
  const count = edge.getUTCDate()
  const index = selected.startsWith(month) ? Number(selected.slice(8))+offset-1 : -1

  useLayoutEffect(() => {
    const popup = grid.current?.parentElement
    if (!popup) return
    const place = (event?:Event) => {
      const r = input.getBoundingClientRect()
      const top = input.closest('[data-field]')?.getBoundingClientRect().top ?? r.top
      const below = window.innerHeight-r.bottom-16
      const room = Math.max(below,top-16)
      // 중앙에 뜬 창의 반 픽셀 좌표가 마지막 날짜를 잘라내지 않게 한다.
      popup.style.setProperty('--room',`${Math.floor(room)}px`)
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
    const item = grid.current?.querySelector<HTMLButtonElement>(`[value="${focusValue}"]`)
    item?.focus({preventScroll:true})
    item?.scrollIntoView({block:'nearest'})
  },[focusValue])

  function commit(value:string,animate=false) {
    // WebKit에서는 valueAsDate에 null을 넣어도 값이 남아 기본 setter로 변경하고 입력 이벤트를 보낸다.
    Reflect.set(HTMLInputElement.prototype,'value',value,input)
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
  function showChoices(unit:Period) {
    window.clearTimeout(dismissal.current)
    slide(0)
    const focused = periodIndex(cursor,unit)
    const first = unit === 'year' ? clampStartYear(focused-5) : focused-focused%12
    setChoices({unit,first,focused})
  }
  function moveChoice(amount:number) {
    if (!choices) return
    const focused = Math.max(lower,Math.min(upper,choices.focused+amount))
    const first = choices.first + (focused < choices.first ? -12 : focused > choices.first+11 ? 12 : 0)
    setChoices({unit,focused,first:unit === 'year' ? clampStartYear(first):first})
  }
  function selectPeriod(value:number) {
    setChoices(undefined)
    change(shiftMonth(cursor,(value-current)*(unit === 'year' ? 12 : 1)))
  }
  function key(e:KeyboardEvent) {
    const columns = choices ? 3 : 7
    const arrows:Record<string,number> = {ArrowRight:1,ArrowLeft:-1,ArrowDown:columns,ArrowUp:-columns}
    const delta = arrows[e.key]
    const page = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1:0
    if (!delta && !page) return
    e.preventDefault()
    e.stopPropagation()
    if (choices) moveChoice(page ? page*12 : delta)
    else change(page ? shiftMonth(cursor,page*(e.shiftKey ? 12:1)) : shiftDay(cursor,delta),true)
  }
  const title = choices && (unit === 'year' ? `${choices.first} – ${choices.first+11}년`:`${choices.first/12}년`)
  const stepName = choices ? unit === 'year' ? '12년':'해' : '달'
  const first = choices?.first ?? current
  const last = choices ? first+11 : current
  return <>
    <div className={styles.header}>
      <div className={styles.titles} aria-live="polite">
        {choices ? <button type="button" aria-label={`${title} 날짜로 돌아가기`}
          onClick={() => setChoices(undefined)}>{title}</button> : <>
          <button type="button" aria-label={`연도 선택, ${year}년`} onClick={() => showChoices('year')}>{year}년</button>
          <button type="button" aria-label={`월 선택, ${m}월`} onClick={() => showChoices('month')}>{m}월</button>
        </>}
      </div>
      {[-1,1].map(step => <button type="button" key={step} aria-label={`${step < 0 ? '이전':'다음'} ${stepName}`}
        disabled={step < 0 ? first <= lower : last >= upper}
        onClick={() => choices ? moveChoice(step*12) : change(shiftMonth(cursor,step))}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={step < 0 ? 'm15 6-6 6 6 6':'m9 6 6 6-6 6'} />
        </svg>
      </button>)}
    </div>
    <div className={styles.grid} ref={grid}>
      {choices ? <fieldset className={styles.choices} aria-label={unit === 'year' ? '연도':'월'}>
        {Array.from({length:12},(_,i) => {
          const value = first+i
          return <button type="button" key={value} value={value} tabIndex={choices.focused === value ? 0:-1}
            disabled={value < lower || value > upper} aria-pressed={value === current} onKeyDown={key}
            onClick={() => selectPeriod(value)}>{unit === 'year' ? `${value}년` : `${value%12+1}월`}</button>
        })}
      </fieldset> : <>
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
      </>}
    </div>
    <div className={styles.footer}>
      {!input.required && <button type="button" disabled={!input.value} onClick={() => commit('')}>지우기</button>}
      <button type="button" disabled={today < min || today > max} onClick={() => commit(today)}>오늘</button>
    </div>
  </>
}
