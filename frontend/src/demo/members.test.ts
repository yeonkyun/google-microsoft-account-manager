import { expect, test } from 'vitest'
import { type Group, occupied } from '../features/groups/model'
import { createDemo } from './server'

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
