import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError } from '../shared/http/request'
import { useSession } from './Session'

export function useSave() {
  const { request } = useSession()
  const query = useQueryClient()
  const [error, setError] = useState<ApiError>()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const [retry,setRetry] = useState<{path:string; key:string; body:string}>()

  async function save<T>(path: string, data: object, method = 'POST',key?:string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(undefined)
    try {
      const saved = await request<T>(path, data, method,key)
      if (key) setRetry(undefined)
      await query.invalidateQueries()
      return saved
    } catch (e) {
      if (key) {
        const rejected = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408
        setRetry(rejected ? undefined : {path,key,body:JSON.stringify(data)})
      }
      setError(e instanceof ApiError ? e : new ApiError('UNKNOWN', '저장 결과를 확인할 수 없습니다. 기록을 먼저 조회하세요.', 0))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  function saveOnce<T>(path:string,data:object) {
    if (retry && (retry.path !== path || retry.body !== JSON.stringify(data))) {
      setError(new ApiError('UNKNOWN','앞서 저장한 거래의 처리 결과를 먼저 확인하세요.',0))
      return
    }
    return save<T>(path,data,'POST',retry?.key ?? crypto.randomUUID())
  }
  function recovery<T>(done:(saved:T) => void) {
    if (!retry) return
    return {
      async repeat() {
        const saved = await save<T>(retry.path, JSON.parse(retry.body),'POST',retry.key)
        if (saved) done(saved)
      },
      leave() {
        setRetry(undefined)
        setError(undefined)
        void query.invalidateQueries()
      },
    }
  }
  return { save, saveOnce, recovery, error:retry ? undefined:error, busy, clear: () => setError(undefined) }
}
