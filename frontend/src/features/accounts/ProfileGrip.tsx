import {useEffect,useRef} from 'react'
import style from './Profiles.module.css'

type Props = {
  email:string; index:number; count:number; locked:boolean
  move:(position:number)=>void; open:()=>void
}

// 포인터를 붙잡은 행은 놓을 때까지 DOM에서 옮기지 않는다. 먼저 행의 위치만 바꾼다.
function drag(button:HTMLButtonElement,pointer:number,start:number,finish:(position?:number)=>void) {
  const table = button.closest('table')
  const row = button.closest('tr')
  if (!row || !table) return
  const body = table.tBodies[0]
  const rows = Array.from(body.rows)
  const from = row.sectionRowIndex
  const initial = row.getBoundingClientRect()
  const main = button.closest('main')
  const scroll = table.scrollHeight > table.clientHeight ? table : document.scrollingElement
  const events = new AbortController()
  const options = {signal:events.signal}
  let y = start
  let frame = 0
  let to = from
  let moving = false

  const draw = () => {
    const bounds = table.getBoundingClientRect()
    const top = Math.max(main?.previousElementSibling?.getBoundingClientRect().bottom || 0,bounds.top + (table.tHead?.offsetHeight || 0))
    const bottom = Math.min(main?.nextElementSibling?.getBoundingClientRect().top || window.innerHeight,bounds.bottom)
    const previous = scroll?.scrollTop
    if (scroll) {
      if (y < top+28) scroll.scrollTop -= 8
      else if (y > bottom-28) scroll.scrollTop += 8
    }
    const delta = y - start + initial.top - body.getBoundingClientRect().top - from*initial.height
    const last = rows.length-1
    const offset = Math.max(-from*initial.height,Math.min((last-from)*initial.height,delta))
    row.style.setProperty('--shift',`${offset}px`)
    const next = from+Math.round(offset/initial.height)
    if (to !== next) {
      to = next
      rows.forEach((item,i) => {
        if (i !== from) item.style.setProperty('--shift',i >= to && i < from ? '100%' : i <= to && i > from ? '-100%' : '0px')
      })
    }
    return scroll?.scrollTop !== previous
  }
  function tick() {
    frame = draw() ? requestAnimationFrame(tick):0
  }
  function stop(event?:PointerEvent) {
    if (events.signal.aborted || (event && event.pointerId !== pointer)) return
    events.abort()
    cancelAnimationFrame(frame)
    const drop = event?.type === 'pointerup' && moving
    if (drop) { y = event.clientY; draw() }
    for (const item of rows) item.style.removeProperty('--shift')
    delete button.dataset.dragging
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer)
    if (moving) finish(drop ? to:undefined)
  }

  button.setPointerCapture(pointer)
  button.addEventListener('pointermove',event => {
    if (event.pointerId !== pointer) return
    y = event.clientY
    if (!moving && Math.abs(y-start) < 5) return
    moving = true
    button.dataset.dragging = ''
    if (!frame) frame = requestAnimationFrame(tick)
  },options)
  button.addEventListener('pointerup',stop,options)
  button.addEventListener('pointercancel',stop,options)
  button.addEventListener('lostpointercapture',stop,options)
  window.addEventListener('blur',() => stop(),options)
  window.addEventListener('keydown',event => {
    if (event.key === 'Escape') stop()
  },options)
  return () => stop()
}

export function ProfileGrip({email,index,count,locked,move,open}:Props) {
  const cancel = useRef<() => void>(undefined)
  const moved = useRef(false)
  useEffect(() => () => cancel.current?.(),[])
  function place(button:HTMLButtonElement,position:number) {
    move(position)
    requestAnimationFrame(() => button.scrollIntoView?.({block:'nearest'}))
  }
  return <button type="button" className={style.grip} aria-disabled={locked}
    aria-label={`${email} 순서 이동`} aria-description={`현재 ${index+1}번. 위아래 방향키로 이동합니다. 누르면 위치를 고르거나 배치를 해제할 수 있습니다.`}
    title="끌거나 방향키로 이동합니다. 눌러서 위치를 선택하거나 배치를 해제합니다."
    onPointerDown={event => {
      if (locked || !event.isPrimary || event.button !== 0) return
      moved.current = false
      if (count < 2) return
      const button = event.currentTarget
      cancel.current = drag(button,event.pointerId,event.clientY,position => {
        moved.current = true
        if (position !== undefined && position !== index) place(button,position)
      })
    }}
    onClick={event => {
      if (!locked && (!moved.current || !event.detail)) open()
    }}
    onKeyDown={event => {
      const target = {ArrowUp:index-1,ArrowDown:index+1,Home:0,End:count-1}[event.key]
      if (target === undefined) return
      event.preventDefault()
      if (locked || event.repeat || event.currentTarget.hasAttribute('data-dragging')) return
      if (target >= 0 && target < count && target !== index) place(event.currentTarget,target)
    }}>
    <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden="true">
      <circle cx="4" cy="3" r="1.5" /><circle cx="10" cy="3" r="1.5" />
      <circle cx="4" cy="9" r="1.5" /><circle cx="10" cy="9" r="1.5" />
      <circle cx="4" cy="15" r="1.5" /><circle cx="10" cy="15" r="1.5" />
    </svg>
  </button>
}
