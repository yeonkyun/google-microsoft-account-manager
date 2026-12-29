import { afterEach, expect, test, vi } from 'vitest'
import { send } from './request'

afterEach(() => { vi.unstubAllGlobals() })
test('동일한 거래 저장을 다시 전송할 때 같은 키를 실제 변경 요청에만 첨부한다',async () => {
  const fetch = vi.fn(async (path:string,_options:RequestInit) =>
    Response.json(path.endsWith('/csrf') ? {token:'example'}:{saved:true}))
  vi.stubGlobal('fetch',fetch)
  for (let i=0;i<2;i++) await send('/enrollments',{},'POST','same')
  const keys = fetch.mock.calls.map(([,o]) => new Headers(o.headers).get('Idempotency-Key'))
  expect(keys).toEqual([null,'same',null,'same'])
})
