import {useId, useLayoutEffect, useRef, useState} from 'react'
import {TextField} from '../../shared/ui/Field'
import type {Account} from './model'
import s from './AccountPicker.module.css'

type Props = {
  accounts: Pick<Account,'id'|'email'>[]
  value: string
  onChange: (id:string) => void
  lockedEmail?: string
}

function revealActive(menu:HTMLElement) {
  menu.scrollIntoView({block:'nearest'})
  menu.querySelector('[data-active]')?.scrollIntoView({block:'nearest'})
}

export function AccountPicker({accounts,value,onChange,lockedEmail}:Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [open,setOpen] = useState(false)
  const [search,setSearch] = useState<string>()
  const list = useRef<HTMLDivElement>(null)
  const [active,highlight] = useState(-1)
  const query = search?.trim().toLowerCase() || ''
  const matches = query ? accounts.filter(a => a.email.toLowerCase().includes(query)):accounts
  const selected = accounts.find(a => a.id === value)
  const target = open && matches[active] ? `${id}-${active}`:undefined
  useLayoutEffect(() => {
    const menu = list.current?.parentElement
    if (!open || !menu) return
    const viewport = window.visualViewport ?? window
    const dialog = menu.closest('dialog')
    const place = () => {
      const visible = window.visualViewport?.height ?? window.innerHeight
      const height = dialog ? Math.min(visible,dialog.clientHeight) : visible
      menu.style.setProperty('--visible-height',`${height}px`)
      menu.toggleAttribute('data-compact',height <= 440)
      revealActive(menu)
    }
    place()
    // 목록이 다시 그려질 때 사용자가 직접 스크롤한 위치는 유지한다.
    const resize = new ResizeObserver(() => menu.scrollIntoView({block:'nearest'}))
    resize.observe(menu)
    viewport.addEventListener('resize',place)
    return () => {
      resize.disconnect()
      viewport.removeEventListener('resize',place)
    }
  },[open])
  useLayoutEffect(() => {
    const menu = list.current?.parentElement
    if (target && menu) revealActive(menu)
  },[target])

  if (lockedEmail !== undefined) return <TextField label="관리 계정" required disabled value={lockedEmail} />

  function show() {
    setOpen(true)
    highlight(selected ? accounts.indexOf(selected):-1)
    input.current?.select()
  }
  function close() {
    setOpen(false)
    setSearch(undefined)
    highlight(-1)
  }
  function choose(accountId:string) {
    onChange(accountId)
    close()
    input.current?.focus()
  }
  return <div className={s.picker}>
    <TextField ref={input} label="관리 계정" required placeholder="이메일 검색 또는 선택"
      inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
      role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={target}
      value={search ?? selected?.email ?? ''}
      onClick={() => { if (!open) show() }}
      onBlur={() => {
        if (search !== undefined && value) onChange('')
        close()
      }}
      onChange={e => {
        setSearch(e.target.value)
        if (list.current) list.current.scrollTop = 0
        setOpen(true)
        highlight(-1)
      }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          if (!open) show()
          const last = matches.length - 1
          highlight(i => e.key === 'ArrowDown' ? Math.min(last,i+1):i <= 0 ? last:i-1)
        } else if (open && !query && (e.key === 'Home' || e.key === 'End')) {
          e.preventDefault()
          highlight(e.key === 'Home' ? 0:matches.length-1)
        } else if (open && e.key === 'Enter') {
          e.preventDefault()
          const item = matches[active] || (query && matches.length === 1 && matches[0])
          if (item) choose(item.id)
        } else if (open && e.key === 'Escape') {
          e.preventDefault()
          close()
        }
      }} />
    <button className={s.toggle} type="button" aria-label={open ? '관리 계정 목록 닫기':'관리 계정 목록 열기'}
      tabIndex={-1} aria-controls={id} onMouseDown={e => e.preventDefault()}
      onClick={() => { input.current?.focus(); if (open) close(); else show() }} />
    <div className={s.menu} hidden={!open}>
      <div role="status">{matches.length ? `${query ? '검색 결과':'전체 계정'} ${matches.length}개`:'일치하는 계정이 없습니다.'}</div>
      <div ref={list} role="listbox" id={id} aria-label="관리 계정">
        {open && matches.map(({id:accountId,email},i) => {
          const start = email.toLowerCase().indexOf(query)
          return <button type="button" role="option" tabIndex={-1} key={accountId} id={`${id}-${i}`}
            aria-label={email} title={email} aria-selected={accountId === value && search === undefined} data-active={i === active || undefined}
            onMouseDown={e => e.preventDefault()} onClick={() => choose(accountId)}>
            {query ? <>{email.slice(0,start)}<b>{email.slice(start,start+query.length)}</b>{email.slice(start+query.length)}</>:email}
          </button>
        })}
      </div>
    </div>
  </div>
}
