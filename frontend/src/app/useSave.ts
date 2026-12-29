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

  async function save<T>(path: string, data: object, method = 'POST') {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(undefined)
    try {
      const saved = await request<T>(path, data, method)
      await query.invalidateQueries()
      return saved
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('UNKNOWN', '저장 결과를 확인할 수 없습니다. 기록을 먼저 조회하세요.', 0))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return { save, error, busy, clear: () => setError(undefined) }
}
