import { type ReactNode, useEffect } from 'react'
import { useLocation, useMatch } from 'react-router'
import { Breadcrumbs, breadcrumbs } from './Breadcrumbs'
import { PageTrail } from '../shared/ui/PageTitle'
import { Link, NavLink } from './links'
import mark from '../shared/ui/icons/orbit.svg'
import compactPlus from '../shared/ui/icons/compact-plus.svg'
import mobilePlus from '../shared/ui/icons/mobile-plus.svg'
import {useViewport} from '../shared/ui/useViewport'
import {Button} from '../shared/ui/Button'
import styles from './Navigation.module.css'

export type Destination = {
  path: string
  title: string
  short?: string
  group?: '홈' | '계정 및 구독' | '운영 설정'
  icon: string
  compactIcon?: string
}

export function Brand() {
  return <Link className={styles.brand} to="/"><img src={mark} alt="" />Orbit</Link>
}

function Entry({ item, compactIcon, end }: { item: Destination; compactIcon?:string; end?:boolean }) {
  const label = compactIcon ? item.short ?? item.title : item.title
  return (
    <NavLink className={styles.entry} end={item.path === '/' || end} to={item.path}
      data-register={item.path === '/buyers/new' || undefined} aria-label={item.title.includes(label) ? item.title : `${label} (${item.title})`}>
      <span className={styles.icon} aria-hidden="true"><i style={{maskImage:`url("${compactIcon ?? item.icon}")`}} /></span>
      {label}
    </NavLink>
  )
}

function revealFocus(target:Element) {
  // 날짜 선택 버튼에 키보드로 진입해도 입력란에 :focus-visible이 적용되지 않을 수 있다.
  if (target.closest('dialog') || !target.matches(':focus-visible, input[type="date"]')) return
  const field = target.closest('[data-field]') ?? target
  field.scrollIntoView?.({block:'nearest'})
}

export function Navigation({ items, children, selector, tools, operator }: {
  items: Destination[]
  children: ReactNode
  selector?: ReactNode
  tools?: ReactNode
  operator?: ReactNode
}) {
  const { pathname } = useLocation()
  const steps = breadcrumbs(pathname,items)
  const title = pathname==='/' ? items.find(item=>item.path==='/')?.title : steps.at(-1)?.title
  const viewport = useViewport()
  const registering = useMatch('/buyers/new')
  const addIcon = viewport === 'mobile' ? mobilePlus : compactPlus
  const shortcuts = (paths:string[]) => paths.map(path => {
    const item = items.find(link => link.path === path)
    if (!item) return null
    return <Entry key={path} item={item} compactIcon={path === '/buyers/new' ? addIcon : item.compactIcon ?? item.icon}
      end={path === '/buyers' && !!registering} />
  })
  useEffect(() => {
    document.title = title ? `${title} | Orbit` : 'Orbit'
  }, [title])
  useEffect(() => {
    const resize = () => {
      const target = document.activeElement
      if (target?.closest('#content')) revealFocus(target)
    }
    window.addEventListener('resize',resize)
    return () => window.removeEventListener('resize',resize)
  }, [])
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#content">본문 바로가기</a>
      {viewport !== 'mobile' && <aside className={styles.rail} aria-label="운영 도구">
        <Brand />
        {viewport === 'desktop' && selector}
        <nav aria-label="주 메뉴">
          {viewport === 'tablet' ? shortcuts(['/', '/tasks', '/buyers', '/accounts', '/quotes', '/cash', '/buyers/new'])
          : (['홈', '계정 및 구독', '운영 설정'] as const).map(group => {
            const links = items.filter(item => item.group === group)
            return links.length > 0 && (
              <section key={group} aria-label={group}><p aria-hidden="true">{group}</p>
                {links.map(item => <Entry key={item.path} item={item} />)}
              </section>
            )
          })}
        </nav>
        {operator}
      </aside>}
      <header className={styles.top}>
        <div className={styles.compact}><Brand />{viewport !== 'desktop' && selector}</div>
        {tools}
        {viewport !== 'desktop' && <Link className={styles.menu} to="/menu" aria-label="전체 메뉴">
          <svg width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </Link>}
        <div className={styles.compact}>{operator}</div>
      </header>
      <main id="content" className={styles.content} onFocus={({target}) => revealFocus(target)}>
        <PageTrail value={steps.length ? props => <Breadcrumbs steps={steps} {...props} /> : null}>{children}</PageTrail>
      </main>
      {viewport === 'mobile' && <nav className={styles.dock} aria-label="빠른 이동">
        {shortcuts(['/', '/buyers', '/buyers/new', '/accounts', '/cash'])}
      </nav>}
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
