import { expect, test } from 'vitest'
import { type Group, occupied } from '../features/groups/model'
import { createDemo } from './server'

test('초대 이메일을 교체할 때도 다른 구매자의 과거 주소와 대조하고 확인을 요구한다',async () => {
  const api = createDemo()
  const [a,b] = await api('/groups?platformId=google') as Group[]
  const old = a.members[0].email
  await api('/groups/1/members',{...a.members[0],version:0,email:'new-owner@example.invalid',
    reason:'교체 요청',confirmation:'연락처 확인'})
  const target = b.members[0]
  const input = {...target,version:0,email:old.toUpperCase(),reason:'이메일 변경',confirmation:'연락처 대조'}
  await expect(api('/groups/2/members',input)).rejects.toMatchObject({code:'CHECK_BUYER'})
  await expect(api('/groups/2/members',{...input,confirmedAddress:old})).resolves.toMatchObject({buyerId:target.buyerId})
  await expect(api('/groups/2/members',{...input,version:1,email:b.members[1].email,
    confirmedAddress:b.members[1].email})).rejects.toMatchObject({code:'DUPLICATE'})
})

test('초대 만료와 재발송은 같은 자리를 유지하고 반환을 확인한 뒤에만 비운다',async () => {
  const send = createDemo()
  const path = '/groups/5/members'
  const load = async () => (await send('/groups?platformId=google') as Group[]).find(g => g.id === '5') as Group
  const before = await load()
  const input = { label:'샘플', email:'sample@example.invalid', version:before.version, status:'sent' }
  const added = await send(path,input) as { id:string }
  await send(path,{ ...input, id:added.id, version:1, status:'expired' })
  const row = await load()
  expect(occupied(row)).toHaveLength(occupied(before).length+1)
  await send(path,{ ...input, id:added.id, version:2 })
  await expect(send(path,{...input, id:added.id, version:3,email:'other@example.invalid'})).rejects.toMatchObject({code:'CONFIRM_CHANGE'})
  await send(path,{ ...input, id:added.id, version:3, email:'other@example.invalid', reason:'요청', confirmation:'기존 내역 확인' })
  await expect(send(path,{ ...input, id:added.id, version:4, email:'other@example.invalid', status:'released' })).rejects.toMatchObject({code:'CONFIRM_RETURN'})
  await send(path,{ ...input, id:added.id, version:4, email:'other@example.invalid', status:'released', returned:true })
  const after = await load()
  expect(occupied(after)).toHaveLength(occupied(before).length)
  expect(after.members.at(-1)?.events.map(e => e.status)).toEqual(['sent','expired','sent','sent','released'])
  expect(after.members.at(-1)?.events.at(-2)).toMatchObject({previous:input.email, reason:'요청'})
})
