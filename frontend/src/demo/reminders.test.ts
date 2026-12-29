import { expect, test } from 'vitest'
import type { Plan } from '../features/subscriptions/model'
import type { Reminder } from '../features/settings/reminders'
import { createDemo } from './server'

test('구매자 만료와 구독 알림을 구분하고 다른 플랫폼의 알림은 연결하지 않는다', async () => {
  const send = createDemo()
  const next = await send('/reminders', { name:'재검토', days:0, active:true, platformId:'google' }) as Reminder
  const [plan] = await send('/plans?platformId=google') as Plan[]
  await send('/plans/1', { ...plan, reminderIds:[next.id,'billing'] }, 'PATCH')
  await expect(send('/plans/1',{ ...plan, version:1, reminderIds:['buyer'] },'PATCH')).rejects.toMatchObject({ code:'INVALID_REMINDER' })
  await expect(send(`/reminders/${next.id}`,{ ...next,days:-1 },'PATCH')).rejects.toMatchObject({ code:'INVALID_REMINDER' })
  await expect(send(`/reminders/${next.id}`,{ ...next,days:Number.MAX_SAFE_INTEGER },'PATCH')).rejects.toMatchObject({ code:'INVALID_REMINDER' })
  await send(`/reminders/${next.id}`,{ ...next, days:5, active:false },'PATCH')
  const other = await send('/reminders?platformId=microsoft') as Reminder[]
  expect(other.some(r => r.name === next.name)).toBe(false)
  const both = await send('/reminders?platformId=google') as Reminder[]
  expect(both.find(r => r.id === next.id)).toMatchObject({ days:5, active:false })
})
