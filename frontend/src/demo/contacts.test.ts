import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Buyer } from '../features/buyers/model'

test('연락처를 추가해도 기본 연락처는 바뀌지 않고 명시적으로 지정할 때만 변경된다',async () => {
  const send = createDemo()
  const read = async () => (await send('/buyers?platformId=google') as Buyer[])[0]
  const before = await read()
  const path = `/buyers/${before.id}/profile`
  await expect(send(path,{version:0,contact:{channelId:'email',value:'잘못된 주소'}})).rejects.toMatchObject({code:'INVALID_CONTACT'})
  await send(path,{version:0,contact:{channelId:'email',value:'mail@example.invalid'}})
  const next = await read()
  expect(next.contacts[0]).toEqual(before.contacts[0])
  expect(next.contacts).toHaveLength(3)
  await expect(send(path,{version:0,primary:'2'})).rejects.toMatchObject({code:'VERSION_CONFLICT'})
  await send(path,{version:1,primary:'2'})
  await send(path,{version:2,payer:'은행 기록',memo:'문의'})
  expect(await read()).toMatchObject({ version:3,terms:before.terms,payments:before.payments,seats:before.seats,memo:'문의' })
  expect((await read()).contacts[0].value).toBe('파랑')
})

test('구매자에 연결한 초대의 실제 발송과 가입은 별도로 확인한다',async () => {
  const send = createDemo()
  const person = (await send('/buyers?platformId=google') as Buyer[])[0]
  const seat = person.seats[0]
  const path = `/groups/${seat.groupId}/members`
  const input = { ...seat,status:'sent',version:0 }
  await expect(send(path,input)).rejects.toMatchObject({code:'CONFIRM_SENT'})
  const recorded = await send(path,{...input,sent:true,sentOn:'2026-01-02'}) as typeof seat
  expect(recorded.status).toBe('sent')
  expect(recorded.events.at(-1)?.sentOn).toBe('2026-01-02')
})
