// Lucian UX/UI Prompt #429 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#429
import {type CSSProperties,type RefObject,useId,useLayoutEffect,useState} from 'react'
import {useCollection} from '../../app/useCollection'
import { Alert } from '../../shared/ui/Alert'
import {Skeleton} from '../../shared/ui/Skeleton'
import search from '../../shared/ui/icons/search.svg'
import type {Buyer} from '../buyers/model'
import d from './Search.module.css'

function suggestions(query:string,buyers:Buyer[],accounts:{email:string}[]) {
  const matches = new Map<string,{value:string;label:string;start:number}>()
  function add(value:string,label:string) {
    const key = value.toLowerCase()
    const start = key.indexOf(query)
    if (start >= 0 && !matches.has(key)) matches.set(key,{value,label,start})
  }
  for (const buyer of buyers) {
    for (const contact of buyer.contacts) add(contact.value,'구매자')
    add(buyer.payer,'입금자명')
    for (const seat of buyer.seats) {
      if (seat.email && seat.status !== 'released') add(seat.email,'초대 이메일')
    }
  }
  for (const account of accounts) add(account.email,'관리 계정')
  return [...matches.values()].sort((a,b) => a.start-b.start).slice(0,4)
}

export function SearchField({box,initial,submit}:{box:RefObject<HTMLInputElement|null>;initial:string;submit:(text:string)=>void}) {
  const id = useId()
  const [text,setText] = useState(initial)
  const [editing,setEditing] = useState(false)
  const [composing,setComposing] = useState(false)
  const [active,highlight] = useState('')
  const query = text.trim().toLowerCase()
  const open = editing && !composing && !!query
  const options = {enabled:open,staleTime:30_000}
  const buyers = useCollection<Buyer>('/buyers',options)
  const accounts = useCollection<{email:string}>('/account-options',options)
  const pending = buyers.isPending || accounts.isPending
  const failed = buyers.error || accounts.error
  const items = open && !pending && !failed ? suggestions(query,buyers.data,accounts.data):[]
  const index = items.findIndex(item => item.value === active)
  const target = index < 0 ? undefined : `${id}-${index}`
  useLayoutEffect(() => {
    const item = target && document.getElementById(target)
    if (!item) return
    const reveal = () => item.scrollIntoView?.({block:'nearest'})
    reveal()
    if (!item.parentElement || !window.ResizeObserver) return
    const resize = new ResizeObserver(reveal)
    resize.observe(item.parentElement)
    return () => resize.disconnect()
  },[target])

  function close() {
    setEditing(false)
    highlight('')
  }
  function choose(value:string) {
    setText(value)
    close()
    box.current?.focus()
  }

  return <form onSubmit={event => {
    event.preventDefault()
    if (composing) return
    if (!query) return box.current?.focus()
    close()
    submit(text.trim())
    box.current?.blur()
  }}>
    <button type="submit" aria-label="검색 실행"><img src={search} alt="" /></button>
    <input ref={box} type="search" aria-label="통합 검색" aria-keyshortcuts="/ Meta+k Control+k"
      aria-autocomplete="list" aria-controls={items.length ? id:undefined} aria-activedescendant={target}
      autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={180}
      placeholder="계정 이메일, 구매자, 입금자명" value={text}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onBlur={close} onClick={() => setEditing(true)}
      onChange={event => {
        const value = event.target.value
        setText(value)
        highlight('')
        setEditing(true)
        if (!value.trim()) submit('')
      }}
      onKeyDown={event => {
        if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && query) {
          event.preventDefault()
          setEditing(true)
          if (!items.length) return
          const next = event.key === 'ArrowDown' ? (index+1)%items.length : index <= 0 ? items.length-1 : index-1
          highlight(items[next].value)
        } else if (event.key === 'Enter' && index >= 0) {
          event.preventDefault()
          choose(active)
        } else if (open && event.key === 'Escape') {
          event.preventDefault()
          close()
        }
      }} />
    <kbd>{/Mac|iPad|iPhone/.test(navigator.platform) ? '⌘ K':'Ctrl K'}</kbd>
    {open && <div className={d.menu}>
      {failed ? <Alert>추천어를 불러오지 못했습니다. 전체 검색을 실행해 주세요.</Alert> :
        pending ? <div role="status" aria-busy="true" aria-label="추천어 불러오는 중" className={d.loading}>
          <Skeleton width="55%" /><Skeleton width="72%" />
        </div> : !items.length ? <p role="status">추천어가 없습니다. 전체 검색을 실행해 보세요.</p> : <>
          <span className={d.live} role="status">추천 검색어 {items.length}개. 위아래 방향키로 선택하세요.</span>
          <div role="listbox" aria-label="추천 검색어" id={id} key={query}
            style={{'--slot': Math.max(0,index)} as CSSProperties}>
            {items.map(({value,label,start},i) => <button type="button" key={value} role="option"
              id={`${id}-${i}`} tabIndex={-1} aria-selected={i===index}
              onMouseDown={e => e.preventDefault()} onPointerMove={() => highlight(value)} onClick={() => choose(value)}>
              <span title={value}>{value.slice(0,start)}<mark>{value.slice(start,start+query.length)}</mark>{value.slice(start+query.length)}</span>
              <small>{label}</small><i aria-hidden="true">↵</i>
            </button>)}
          </div>
        </>}
    </div>}
  </form>
}
