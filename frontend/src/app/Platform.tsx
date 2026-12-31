import { useQuery } from '@tanstack/react-query'
import { createContext, type ReactNode, useContext, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { LoadingContent, Skeleton } from '../shared/ui/Skeleton'
import { useViewport } from '../shared/ui/useViewport'
import mark from '../shared/ui/icons/orbit.svg'
import { Button } from '../shared/ui/Button'
import { SelectField } from '../shared/ui/Field'
import google from '../shared/ui/icons/google.svg'
import styles from './Navigation.module.css'
import { SessionPanel, useSession } from './Session'
import s from '../shared/ui/Page.module.css'

export type Platform = { id: string; name: string }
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
        <p role="alert">접근 권한과 서버 연결을 확인하세요.</p>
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

export function PlatformSelect() {
  const { platform, options, choose } = usePlatform()
  return (
    <div className={styles.platform}>
      {platform.id === 'google' && <img src={google} alt="" />}
      <SelectField compact label="플랫폼" value={platform.id} onChange={e => choose(e.currentTarget.value)}>
        {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </SelectField>
    </div>
  )
}
