import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, type Transport } from '../shared/http/request'
import { Alert, ToastScope } from '../shared/ui/Alert'
import { Button } from '../shared/ui/Button'
import { LoadingField, LoadingStatus, Skeleton } from '../shared/ui/Skeleton'
import { TextField } from '../shared/ui/Field'
import mark from '../shared/ui/icons/orbit.svg'
import styles from './Session.module.css'

type Operator = {
  state: 'active' | 'verify' | 'anonymous' | 'denied'
  name?: string
  setup?: { key: string; qrPng: string }
}
type Client = {
  name: string
  demo: boolean
  logout: () => void
  request: <T>(path: string, body?: unknown, method?: string, key?:string) => Promise<T>
}

const Context = createContext<Client | null>(null)
export function useSession() {
  const client = useContext(Context)
  if (!client) throw new Error('운영자 세션이 필요합니다.')
  return client
}

export function Session({ children, demo = false, send }: {
  children: ReactNode; demo?: boolean; send: Transport
}) {
  const [operator, setOperator] = useState<Operator>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    if (!checking) return
    let current = true
    send('/session').then(result => {
      if (!current) return
      setChecking(false)
      setOperator(result as Operator)
    }).catch(error => {
      if (!current) return
      setChecking(false)
      if (error instanceof ApiError && error.status === 401) setOperator({ state: 'anonymous' })
      else if (error instanceof ApiError && error.status === 403) setOperator({ state:'denied' })
      else setMessage('서버에 연결할 수 없습니다.')
    })
    return () => { current = false }
  }, [send, checking])

  function close(reason: string) {
    setOperator({ state: 'anonymous' })
    setMessage(reason)
    navigate('/login', { replace: true })
  }

  async function authenticate(path: string, data: object) {
    setBusy(true)
    setMessage('')
    try {
      const result = await send(path, data) as Operator
      setOperator(result)
      if (result.state === 'active') navigate('/', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') close(error.message)
      else setMessage(error instanceof ApiError ? error.message : '서버 연결을 확인한 후 다시 시도하세요.')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setOperator(undefined)
    setBusy(true)
    try {
      await send('/session/logout', {})
      close('')
    } catch {
      close('서버에서 로그아웃을 확인하지 못했습니다. 브라우저를 닫아 주세요.')
    } finally {
      setBusy(false)
    }
  }

  if (!operator && busy) return <SessionPanel><p role="status">로그아웃 중입니다.</p></SessionPanel>

  if (checking) return <SessionPanel>
    <LoadingStatus>로그인 상태를 확인하는 중입니다.</LoadingStatus>
    <div className={styles.checking} aria-busy="true" aria-hidden="true">
      <div><h1><Skeleton width={130} height={24} /></h1><p><Skeleton width="68%" /></p></div>
      <LoadingField label="이메일" />
      <LoadingField label="비밀번호" />
      <Skeleton height={48} />
    </div>
  </SessionPanel>

  if (operator?.state === 'denied') return <SessionPanel>
    <h1>접근 권한이 없습니다</h1>
    <Alert>현재 계정으로 이 화면을 열 수 없습니다. 권한을 변경했다면 다시 확인하거나 다른 계정으로 로그인하세요.</Alert>
    <div className={styles.actions}>
      <Button onClick={() => { setOperator(undefined); setMessage(''); setChecking(true) }}>권한 다시 확인</Button>
      <Button variant="secondary" onClick={logout}>로그아웃</Button>
    </div>
  </SessionPanel>

  if (operator?.state === 'active') {
    const client: Client = {
      name: operator.name || '운영자', demo, logout,
      async request<T>(path: string, body?: unknown, method?: string, key?:string) {
        try {
          return await send(path, body, method, key) as T
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) close('세션이 만료됐습니다. 다시 로그인해 주세요.')
          if (error instanceof ApiError && error.status === 403 && error.code === 'ACCESS_DENIED') {
            setOperator(current => current === operator ? {state:'denied'}:current)
          }
          throw error
        }
      },
    }
    return <Workspace client={client}>{children}</Workspace>
  }

  const verify = operator?.state === 'verify'
  const setup = verify && !demo ? operator.setup : undefined
  return (
    <SessionPanel>
        {!operator ? (
          <>
            <Alert as="h1">{message}</Alert>
            <Button onClick={() => { setMessage(''); setChecking(true) }}>다시 시도</Button>
          </>
        ) : (
          <form key={operator.state} onSubmit={event => {
            event.preventDefault()
            const data = Object.fromEntries(new FormData(event.currentTarget))
            void authenticate(verify ? '/session/verify' : '/session/login', data)
          }}>
            <div>
              <h1>{setup ? '인증 앱 연결' : verify ? '2단계 인증' : '운영자 로그인'}</h1>
              <p>{demo ? '가상 데이터로 체험합니다. 실제 로그인 정보는 필요 없습니다.' :
                setup ? '인증 앱으로 QR 코드를 스캔한 뒤, 앱에 표시된 여섯 자리 코드를 입력하세요.' :
                verify ? '인증 앱에서 여섯 자리 코드를 확인하세요.' : '등록한 운영자 계정으로 접속하세요.'}</p>
            </div>
            {setup && <div className={styles.pairing}>
              <img alt="인증 앱 연결용 QR 코드" src={`data:image/png;base64,${setup.qrPng}`} />
              <details>
                <summary>직접 입력할 설정 키 보기</summary>
                <code>{setup.key}</code>
              </details>
            </div>}
            {!demo && (verify ? (
              <TextField label="인증 코드" type="password" name="code" autoComplete="one-time-code"
                inputMode="numeric" maxLength={6} pattern="[0-9]{6}" required />
            ) : <>
              <TextField label="이메일" name="email" autoComplete="username" type="email" required />
              <TextField label="비밀번호" name="password" type="password" autoComplete="current-password" required />
            </>)}
            {message && <Alert>{message}</Alert>}
            <Button size="large" type="submit" loading={busy}>
              {demo ? verify ? '체험 인증 완료' : '체험 시작' : verify ? '인증 후 계속' : '로그인'}
            </Button>
            {verify && <Button variant="secondary" disabled={busy}
              onClick={logout}>다른 계정으로 로그인</Button>}
          </form>
        )}
    </SessionPanel>
  )
}

export function SessionPanel({children}:{children:ReactNode}) {
  return <ToastScope><main className={styles.page}>
    <div className={styles.panel}>
      <div className={styles.brand}><img src={mark} alt="" />Orbit</div>
      {children}
    </div>
  </main></ToastScope>
}

function Workspace({ client, children }: { client: Client; children: ReactNode }) {
  const [query] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  useEffect(() => () => query.clear(), [query])
  return <Context value={client}><QueryClientProvider client={query}><ToastScope>{children}</ToastScope></QueryClientProvider></Context>
}
