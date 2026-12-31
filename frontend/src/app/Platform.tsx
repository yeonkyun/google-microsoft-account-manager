import { useQuery } from '@tanstack/react-query'
import { createContext, type ReactNode, useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Alert } from '../shared/ui/Alert'
import { LoadingContent, Skeleton } from '../shared/ui/Skeleton'
import { useViewport } from '../shared/ui/useViewport'
import mark from '../shared/ui/icons/orbit.svg'
import { Button } from '../shared/ui/Button'
import { isPlatformIcon } from '../features/settings/platformIcon'
import google from '../shared/ui/icons/google.svg'
import styles from './Navigation.module.css'
import { SessionPanel, useSession } from './Session'
import s from '../shared/ui/Page.module.css'

export type Platform = { id: string; name: string; icon?: string | null }
type Selection = {
  platform: Platform; options: Platform[]; choose: (id: string, path?: string) => void
  views: Map<string, unknown>
}
const Context = createContext<Selection | null>(null)

export function usePlatform() {
  const scope = useContext(Context)
  if (!scope) throw new Error('플랫폼을 확인해 주세요.')
  return scope
}

function WorkspaceLoading() {
  const viewport = useViewport()
  const brand = <span className={styles.brand}><img src={mark} alt="" />Orbit</span>
  return <div className={styles.shell}>
    {viewport !== 'mobile' && <aside className={styles.rail} aria-hidden="true">
      {brand}
      <Skeleton height={44} />
      <nav className={s.page} aria-hidden="true">
        {[76,98,68,92,82,56,94,74,66,80,64].map(width => <Skeleton key={width} width={`${width}%`} height={24} />)}
      </nav>
    </aside>}
    <div className={styles.top} aria-hidden="true">
      {viewport !== 'desktop' && brand}
      <Skeleton width={viewport === 'desktop' ? 520 : 132} height={40} />
    </div>
    <main className={styles.content}>
      <LoadingContent>플랫폼을 불러오는 중입니다.</LoadingContent>
    </main>
    {viewport === 'mobile' && <div className={styles.dock} aria-hidden="true">
      {['홈','구매자','등록','계정','정산'].map(key => <Skeleton key={key} width="20%" height={56} />)}
    </div>}
  </div>
}

export function PlatformScope({ children }: { children: ReactNode }) {
  const { request, logout } = useSession()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const id = params.get('platform')
  const [views] = useState(() => new Map<string, unknown>())
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['platforms'], queryFn: () => request<Platform[]>('/platforms'),
  })
  if (isPending) return <WorkspaceLoading />
  const platform = data?.find(item => item.id === (id || 'google')) || (!id ? data?.[0] : undefined)
  if (data?.length && !error && !platform) return (
    <SessionPanel>
      <h1>플랫폼을 찾을 수 없습니다</h1>
      <div className={s.page}>
        <p>주소가 올바른지 확인하거나 기본 플랫폼에서 다시 시작하세요.</p>
        <Link className={s.primary} to="/" replace>기본 플랫폼으로 이동</Link>
      </div>
    </SessionPanel>
  )
  if (!data || !platform || error) return (
    <SessionPanel>
      <h1>플랫폼을 불러오지 못했습니다</h1>
      <div className={s.page}>
        <Alert>접근 권한과 서버 연결을 확인하세요.</Alert>
        <div className={s.actions}>
          <Button onClick={() => refetch()}>다시 시도</Button>
          <Button variant="secondary" onClick={logout}>로그아웃</Button>
        </div>
      </div>
    </SessionPanel>
  )
  function choose(next: string, target?: string) {
    views.clear()
    const path = pathname.startsWith('/settings/') ? pathname : `/${pathname.split('/')[1]}`
    navigate(`${target || path}?platform=${encodeURIComponent(next)}`)
  }
  return <Context value={{ platform, options: data, choose, views }} key={platform.id}>{children}</Context>
}

export function useView<T>(name: string, initial: T, fromLink?: Partial<T>): [T, (next: T) => void] {
  const { views, platform } = usePlatform()
  const location = useLocation()
  const key = `${platform.id}:${name}`
  const entry = `${key}:entry`
  const [value, set] = useState(() => views.get(key) as T ?? initial)
  const current = fromLink && views.get(entry) !== location.key ? {...initial,...fromLink}:value
  return [current, next => { views.set(entry,location.key); views.set(key, next); set(next) }]
}

export function PlatformIcon({id,name,icon,preview}:Platform & {preview?:boolean}) {
  const custom = isPlatformIcon(icon)
  return <span className={styles.platformMark} data-platform={custom ? 'custom':id}
    data-preview={preview} aria-hidden={!preview || !custom}>
    {custom ? <img src={icon} alt={preview ? '플랫폼 아이콘 미리보기':''} /> :
      id === 'google' ? <img src={google} alt="" /> : id === 'microsoft' ? null : [...name.trim()][0] || '+'}
  </span>
}

function platformLabel(item: Platform) {
  return <><PlatformIcon {...item} /><span>{item.name}</span></>
}

export function PlatformSelect() {
  const { platform, options, choose, views } = usePlatform()
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [active, setActive] = useState(-1)
  const current = options.indexOf(platform)
  const open = active >= 0
  const target = open ? `${id}-${active}` : undefined
  useLayoutEffect(() => {
    if (views.delete('focusPlatform')) trigger.current?.focus()
  }, [views])
  useLayoutEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView?.({block:'nearest'})
  }, [target])

  function select(item: Platform) {
    setActive(-1)
    if (item.id === platform.id) return
    choose(item.id)
    views.set('focusPlatform', true)
  }

  return (
    <div className={styles.platform}>
      <button type="button" role="combobox" ref={trigger} title={platform.name}
        aria-label={`플랫폼 선택, 현재 ${platform.name}`} aria-controls={id} aria-expanded={open}
        aria-activedescendant={target} onBlur={() => setActive(-1)}
        onClick={event => {
          event.currentTarget.focus()
          setActive(open ? -1 : current)
        }}
        onKeyDown={event => {
          const key = event.key
          if (key === 'ArrowDown' || key === 'ArrowUp') {
            const next = (open ? active : current) + (key === 'ArrowDown' ? 1 : -1)
            setActive((next + options.length) % options.length)
          } else if (key === 'Home') setActive(0)
          else if (key === 'End') setActive(options.length - 1)
          else if (open && key === 'Escape') setActive(-1)
          else if (open && (key === 'Enter' || key === ' ')) select(options[active])
          else return
          event.preventDefault()
        }}>{platformLabel(platform)}</button>
      <div id={id} role="listbox" aria-label="플랫폼" hidden={!open}>
        {open && options.map((item, index) =>
          <button key={item.id} type="button" role="option" tabIndex={-1} id={`${id}-${index}`}
            aria-selected={item.id === platform.id} data-active={index === active || undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => select(item)}>
            {platformLabel(item)}
          </button>
        )}
      </div>
    </div>
  )
}
