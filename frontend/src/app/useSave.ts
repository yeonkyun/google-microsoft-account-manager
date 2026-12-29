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
  const retry = useRef<{path:string; key:string} | undefined>(undefined)

  async function save<T>(path: string, data: object, method = 'POST',key?:string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(undefined)
    try {
      const saved = await request<T>(path, data, method,key)
      if (key) retry.current = undefined
      await query.invalidateQueries()
      return saved
    } catch (e) {
      if (key && e instanceof ApiError && e.status >= 400 && e.status < 500 && e.code !== 'REQUEST_KEY_REUSED') {
        retry.current = undefined
      }
      setError(e instanceof ApiError ? e : new ApiError('UNKNOWN', '저장 결과를 확인할 수 없습니다. 기록을 먼저 조회하세요.', 0))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  function saveOnce<T>(path:string,data:object) {
    if (retry.current && retry.current.path !== path) {
      setError(new ApiError('UNKNOWN','앞서 저장한 거래의 처리 결과를 먼저 확인하세요.',0))
      return
    }
    retry.current ??= {path,key:crypto.randomUUID()}
    return save<T>(path,data,'POST',retry.current.key)
  }
  return { save, saveOnce, error, busy, clear: () => setError(undefined) }
}
