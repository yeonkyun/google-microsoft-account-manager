import { expect, test } from 'vitest'
import type { Buyer } from '../features/buyers/model'
import { quote } from '../features/buyers/quote'
import { invitationPrice } from '../features/buyers/invitation'
import type { Group } from '../features/groups/model'
import { day, shiftDay } from '../shared/dates'
import { createDemo } from './server'

test('회차가 바뀌면 새 만료일과 한도를 제시하고 기존 회차의 일수를 차감하지 않는다',async () => {
  const api = createDemo()
  const group = (await api('/groups?platformId=google') as Group[])[1]
  const sub = {...group.subscriptions[0],start:'2026-07-01',paidThrough:'2026-07-31',
    nextBill:'2026-08-01',maintainUntil:'2026-10-31'}
  const line = quote(sub,sub.start,1)
  if (!line) throw Error('회차 없음')
  expect(invitationPrice(line,'2026-07-02')).toMatchObject({amount:4640,sentOn:'2026-07-02'})
  expect(invitationPrice({...line,basis:'full'},'2026-07-02')).toBeUndefined()
  expect(invitationPrice(line,'2026-08-02',sub)).toEqual({sentOn:'2026-08-02',review:true,end:'2026-08-31'})
  expect(invitationPrice(line,'2026-08-02',{...sub,maintainUntil:''})).toEqual({sentOn:'2026-08-02',review:true})
})

test('최초 발송일로 한 번만 비교하고 안내액, 입금액과 이용 기간은 보존한다',async () => {
  const api = createDemo()
  const group = (await api('/groups?platformId=google') as Group[])[1]
  const sub = group.subscriptions[0]
  const line = quote(sub,shiftDay(day(),-2),3)
  if (!line) throw Error('회차 없음')
  const email = 'contact@example.invalid'
  const payer = '예시'
  const result = await api('/enrollments',{platformId:'google',groupId:group.id,version:group.version,
    email,payer,contact:{channelId:'open',value:payer},lines:[line],payment:{amount:line.amount,date:day(),memo:''}},
    'POST','book') as {id:string}
  const load = async () => (await api('/buyers?platformId=google') as Buyer[]).find(b => b.id === result.id) as Buyer
  const before = await load()
  const input = {id:before.seats[0].id,label:payer,email,status:'sent',sent:true}
  await api('/groups/2/members',{...input,version:1,sentOn:shiftDay(day(),-1)})
  await api('/groups/2/members',{...input,version:2,sentOn:day()})
  const after = await load()
  expect(after.payments).toEqual(before.payments)
  expect(after.terms[0]).toMatchObject({...before.terms[0],adjustment:{sentOn:shiftDay(day(),-1),amount:line.amount-160}})
  expect(after.seats[0].events.filter(e => e.sentOn)).toHaveLength(2)
})
