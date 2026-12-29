import { expect,test } from 'vitest'
import { type Buyer, latestTerms, unpaid } from '../features/buyers/model'
import type { Group } from '../features/groups/model'
import { day,shiftDay } from '../shared/dates'
import { createDemo } from './server'

test('연장 거절이나 한 구독의 만료만으로 자리가 반환되지 않는다',async () => {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[])[0]
  const b = await load()
  const [a,c] = b.terms
  const path = `/buyers/${b.id}/terms`
  await send(path,{id:a.id,version:0,end:a.end,declined:true,reason:'의사 확인'},'PATCH')
  expect(latestTerms(await load())[0]).toMatchObject({declined:true,end:a.end})
  const end = shiftDay(day(),-1)
  await send(path,{id:a.id,version:1,end,declined:true,reason:'중도 종료'},'PATCH')
  const group = (await send('/groups?platformId=google') as Group[])[1]
  const release = () => send('/groups/2/members',{...group.members[0],status:'released',returned:true,version:group.version})
  await expect(release()).rejects.toMatchObject({code:'LIVE_TERM'})
  const updated = await load()
  expect(updated.terms[0]).toMatchObject({end,originalEnd:a.end})
  expect(updated.terms[1]).toEqual(c)
  expect(updated.payments).toEqual(b.payments)
  await send(path,{id:c.id,version:2,end,reason:'사용 종료'},'PATCH')
  await release()
  expect((await load()).seats[0].status).toBe('released')
})

test('입금 대기 신청 취소와 만료일 조정은 이력을 남기며 결제 사실을 만들지 않는다',async () => {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[]).find(b => b.number === '00416') as Buyer
  const b = await load()
  const path = `/buyers/${b.id}/terms`
  const request = {id:b.terms[0].id,version:0,reason:'문의 취소'}
  await expect(send(path,{...request,end:'2099-12-01'},'PATCH')).rejects.toThrow()
  await send(path,{...request,cancel:true},'PATCH')
  const item = await load()
  expect(unpaid(item)).toEqual([])
  expect(item.payments).toEqual([])
  expect(item.events.at(-1)?.title).toContain('문의 취소')
})
