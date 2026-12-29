import { type ReactNode, useEffect } from 'react'
import { useLocation } from 'react-router'
import { Link, NavLink } from './links'
import mark from '../shared/ui/icons/orbit.svg'
import {Button} from '../shared/ui/Button'
import styles from './Navigation.module.css'

export type Destination = {
  path: string
  title: string
  short?: string
  group: '홈' | '계정 및 구독' | '운영 설정'
  icon?: string
}

export function Brand() {
  return <Link className={styles.brand} to="/"><img src={mark} alt="" />Orbit</Link>
}

function Entry({ item }: { item: Destination }) {
  return (
    <NavLink className={styles.entry} end={item.path === '/' || item.path === '/buyers'} to={item.path} aria-label={item.title}>
      {item.icon ? <img alt="" src={item.icon} /> : <i aria-hidden="true" />}
      <span>{item.title}</span><small>{item.short || item.title}</small>
    </NavLink>
  )
}

export function Navigation({ items, children, selector, tools, operator }: {
  items: Destination[]
  children: ReactNode
  selector?: ReactNode
  tools?: ReactNode
  operator?: ReactNode
}) {
  const { pathname } = useLocation()
  useEffect(() => {
    const current = items.find(item => item.path === pathname)
    document.title = current ? `${current.title} · Orbit` : 'Orbit'
  }, [items, pathname])
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#content">본문 바로가기</a>
      <aside className={styles.rail} aria-label="운영 도구">
        <Brand />
        {selector}
        <nav aria-label="주 메뉴">
          {(['홈', '계정 및 구독', '운영 설정'] as const).map(group => {
            const links = items.filter(item => item.group === group && item.path !== '/buyers/new')
            return links.length > 0 && (
              <div key={group}><p>{group}</p>
                {links.map(item => <Entry key={item.path} item={item} />)}
              </div>
            )
          })}
        </nav>
        {operator}
      </aside>
      <header className={styles.top}>
        <div className={styles.compact}><Brand />{selector}</div>
        {tools}
        <Link className={styles.menu} to="/menu" aria-label="전체 메뉴">
          <span>전체 메뉴</span>
          <svg width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </Link>
        <div className={styles.compact}>{operator}</div>
      </header>
      <main id="content" className={styles.content}>{children}</main>
      <nav className={styles.dock} aria-label="빠른 이동">
        {['/', '/buyers', '/buyers/new', '/accounts', '/cash'].map(path => {
          const item = items.find(link => link.path === path)
          return item && <Entry key={path} item={item} />
        })}
      </nav>
    </div>
  )
}

export function Menu({ items,logout }: { items: Destination[];logout:()=>void }) {
  return (
    <section className={styles.sheet}>
      <h1>전체 메뉴</h1>
      <div className={styles.grid}>
        {items.map(item => <Entry key={item.path} item={item} />)}
        <Button className={styles.signOut} variant="secondary" onClick={logout}>로그아웃</Button>
      </div>
    </section>
  )
}
