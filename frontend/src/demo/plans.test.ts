import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Plan } from '../features/subscriptions/model'

test('같은 이름의 통화별 요금제를 분리하고 플랫폼과 변경 버전을 확인한다', async () => {
  const send = createDemo()
  const item = { name:'New', platformId:'microsoft', cost:'1000', monthlyWon:4800, currency:'KRW', cycle:1, mode:'group', workspace:false }
  const a = await send('/plans', item) as Plan
  const b = await send('/plans', { ...item, currency:'JPY' }) as Plan
  expect(a.id).not.toBe(b.id)
  await expect(send('/plans', { ...item,name:' new ' })).rejects.toMatchObject({ code:'PLAN_DUPLICATE' })
  const path = `/plans/${a.id}`
  await send(path, { ...item, monthlyWon:5500, version:0 }, 'PATCH')
  await expect(send(path, { ...item, version:0 }, 'PATCH')).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await expect(send('/plans', { ...item, workspace:true })).rejects.toMatchObject({ code:'INVALID_PLAN' })
  await expect(send('/plans', { ...item, cost:'1.45' })).rejects.toMatchObject({ code:'INVALID_PLAN' })
  expect((await send('/plans?platformId=google') as Plan[]).some(p => p.id === a.id)).toBe(false)
})
