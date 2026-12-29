import { useQuery } from '@tanstack/react-query'
import { createContext, type ReactNode, useContext, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../shared/ui/Button'
import { SelectField } from '../shared/ui/Field'
import google from '../shared/ui/icons/google.svg'
import styles from './Navigation.module.css'
import { useSession } from './Session'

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

export function PlatformScope({ children }: { children: ReactNode }) {
  const { request, logout } = useSession()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const [id, setId] = useState(() => params.get('platform') || 'google')
  const [views] = useState(() => new Map<string, unknown>())
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['platforms'], queryFn: () => request<Platform[]>('/platforms'),
  })
  if (isPending) return <div className={styles.sheet} role="status">플랫폼을 불러오는 중입니다.</div>
  const platform = data?.find(item => item.id === (params.get('platform') || id)) || data?.[0]
  if (!data || !platform || error) return (
    <main className={styles.sheet}>
      <p role="alert">플랫폼을 불러오지 못했습니다. 접근 권한과 서버 연결을 확인하세요.</p>
      <Button onClick={() => refetch()}>다시 시도</Button>
      <Button variant="secondary" onClick={logout}>로그아웃</Button>
    </main>
  )
  function choose(next: string, target?: string) {
    views.clear()
    setId(next)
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
  const [value, set] = useState(() => fromLink && views.get(entry) !== location.key ?
    {...initial,...fromLink}:views.get(key) as T ?? initial)
  return [value, next => { views.set(entry,location.key); views.set(key, next); set(next) }]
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
