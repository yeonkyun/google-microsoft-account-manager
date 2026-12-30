import { expect, test } from 'vitest'
import { day, shiftDay, shiftMonth } from '../../shared/dates'
import { through, reminderDates } from './calendar'
import { createDemo } from '../../demo/server'
import type { Subscription } from './model'
import type { Reminder } from '../settings/reminders'

test('서울 날짜와 말일을 윤년에도 보존한다', () => {
  expect(day(new Date('2024-02-29T15:00:00Z'))).toBe('2024-03-01')
  expect(shiftDay('2024-03-01', -1)).toBe('2024-02-29')
  expect(shiftMonth('2024-01-31', 1)).toBe('2024-02-29')
  expect(shiftMonth('2024-01-31', 2)).toBe('2024-03-31')
  expect(shiftMonth('2024-03-31',-1)).toBe('2024-02-29')
})

test('제공 한도는 확인한 혜택을 넘지 않고 날짜 없는 알림은 제외한다', async () => {
  const send = createDemo()
  const [row] = await send('/subscriptions?platformId=google') as Subscription[]
  const rules = await send('/reminders?platformId=google') as Reminder[]
  const sub = { ...row, paidThrough:'2026-08-09', maintainUntil:'2026-10-09', deal:'student' as const,
    nextBill:'2026-08-10', benefitEnd:'2026-09-09', endsOn:'' }
  expect(through(sub)).toBe('2026-09-09')
  expect(through({ ...sub,benefitEnd:'' })).toBe('')
  expect(through({ ...sub,maintainUntil:'' })).toBe('2026-08-09')
  expect(reminderDates(sub,rules).map(d => d.from)).toEqual(['2026-08-07','2026-08-10'])
  expect(reminderDates({ ...sub,benefitEnd:'' },rules)).toHaveLength(1)
})

test('유지 계획을 결제 확보일보다 앞당길 수 있고 개인용 요금제는 제공 기한이 없다', async () => {
  const [,row] = await createDemo()('/subscriptions?platformId=google') as Subscription[]
  const sub = {...row,paidThrough:'2026-12-31',maintainUntil:'2026-09-30'}
  expect(through(sub)).toBe('2026-09-30')
  expect(through({...sub,plan:{...sub.plan,mode:'none'}})).toBe('')
})
