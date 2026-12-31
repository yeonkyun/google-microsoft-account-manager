// Lucian UX/UI Prompt #415 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#415
import { type ComponentProps, useState } from 'react'
import { matchPath } from 'react-router'
import { Link } from './links'
import type { Destination } from './Navigation'
import s from './Breadcrumbs.module.css'

const pages = [
  ['/search','통합 검색'],
  ['/buyers/expiring','만료 예정 구매자'],
  ['/buyers/:id','구매자 상세'],
  ['/accounts/archive','보관함'],
  ['/accounts/import','계정 가져오기'],
  ['/accounts/new','계정 등록'],
  ['/accounts/:id','계정 상세'],
  ['/accounts/:id/edit','계정 수정'],
  ['/subscriptions/new','구독 추가'],
  ['/subscriptions/:id','구독 상세'],
  ['/subscriptions/:id/edit','구독 수정'],
  ['/plans/new','요금제 등록'],
  ['/plans/:id/edit','요금제 수정'],
  ['/groups/:id','그룹 상세'],
  ['/settings/platforms','플랫폼'],
  ['/settings/channels','연락 채널'],
  ['/settings/reminders','알림'],
  ['/settings/renewal-message','연장 안내문'],
] as const

export function breadcrumbs(pathname:string,items:Destination[]) {
  const paths = pathname.split('/').filter(Boolean)
  const current = `/${paths.join('/')}`
  const steps = paths.map((_,i) => {
    const path = `/${paths.slice(0,i+1).join('/')}`
    const title = items.find(item => item.path === path.toLowerCase())?.title ?? pages.find(([key]) => matchPath(key,path))?.[1]
    return {path,title}
  }).filter(step => step.title)
  if (current.toLowerCase() === '/activity') steps.unshift({path:'/settings',title:'설정'})
  return steps.at(-1)?.path === current ? steps : []
}

function focusStep(item:HTMLLIElement|null) {
  item?.querySelector('a')?.focus({preventScroll:true})
}

export function Breadcrumbs({steps,children,...props}:ComponentProps<'h1'> & {steps:ReturnType<typeof breadcrumbs>}) {
  const [expanded,expand] = useState(false)
  const collapsed = steps.length > 2 && !expanded
  return <nav className={s.trail} aria-label="이동 경로">
    <ol>
      <li><Link to="/" aria-label="홈으로 이동">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 7 8 2.5 13.5 7v6.5H9.8V10H6.2v3.5H2.5z" />
        </svg>
      </Link></li>
      {collapsed && <li><button type="button" aria-label="중간 경로 펼치기" onClick={() => expand(true)}>…</button></li>}
      {steps.map(({path,title},i) => {
        const middle = i < steps.length-2
        if (collapsed && middle) return null
        return <li key={path} ref={expanded && i===0 ? focusStep:undefined} className={middle ? s.reveal:undefined}>
          {i === steps.length-1 ? <h1 {...props} aria-current="page">{children ?? title}</h1> :
            <Link to={path}>{title}</Link>}
        </li>
      })}
    </ol>
  </nav>
}
