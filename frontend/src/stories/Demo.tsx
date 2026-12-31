import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { App } from '../app/App'
import { Session } from '../app/Session'
import { createDemo } from '../demo/server'
import { ApiError, type Transport } from '../shared/http/request'

export function Demo({ path = '/', team, failure, loading }: { path?: string; loading?: boolean | 'session' | 'platforms'; team?:'send'|'accept'; failure?:401|403|409|503|'lost' }) {
  const [send] = useState(():Transport => {
    const api = createDemo(team)
    if (!failure && !loading) return api
    let failed = false
    return async (url,...args) => {
      if (loading === true ? url !== '/session' && url !== '/platforms' : loading && url === `/${loading}`) {
        return new Promise(() => {})
      }
      if (!failed && failure === 409 && url === '/accounts/3' && args[1] === 'PATCH') {
        failed = true
        await api(url,{version:0,country:'대한민국',allowNew:false,accountStatus:'suspended'},'PATCH')
      }
      if (!failed && failure === 'lost' && url === '/enrollments') {
        failed = true
        await api(url,...args)
        throw new Error('저장 후 응답 유실')
      }
      if (!failed && (failure === 401 || failure === 403 || failure === 503) && url.startsWith('/account-options?')) {
        failed = true
        if (failure === 403) throw new ApiError('ACCESS_DENIED','접근 권한이 없습니다.',403)
        throw new ApiError('UNAVAILABLE','운영 현황을 확인할 수 없습니다.',failure)
      }
      return api(url,...args)
    }
  })
  return <MemoryRouter initialEntries={[path]}><Session demo send={send}><App /></Session></MemoryRouter>
}
