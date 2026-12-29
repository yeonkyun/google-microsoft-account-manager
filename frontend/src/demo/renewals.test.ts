import { expect,test } from 'vitest'
import { type Buyer, latestTerms } from '../features/buyers/model'
import { renewal } from '../features/buyers/renewal'
import type { Group } from '../features/groups/model'
import { day,shiftDay } from '../shared/dates'
import { createDemo } from './server'

async function setup() {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[])[0]
  const b = await load()
  const groups = await send('/groups?platformId=google') as Group[]
  const lines = b.terms.map(t => renewal(t,groups,1))
  const data = {version:b.version,lines,payment:{payer:b.payer,date:day(),amount:7800,memo:''}}
  const submit = (input:object,key='one') => send(`/buyers/${b.id}/renewals`,input,'POST',key)
  return {load,b,groups,lines,data,submit}
}

test('안내만으로 만료일이 바뀌지 않고 두 구독을 각 만료일 다음 날부터 한 번에 연장한다',async () => {
  const {load,b,lines,submit,data} = await setup()
  expect(lines.map(l => l?.start)).toEqual(b.terms.map(t => shiftDay(t.end,1)))
  expect(await load()).toEqual(b)
  const saved = await submit(data)
  expect(await submit(data)).toEqual(saved)
  const updated = await load()
  expect(updated.payments).toHaveLength(2)
  expect(updated.terms).toHaveLength(4)
  expect(latestTerms(updated).map(t => t.end).sort()).toEqual(lines.map(t => t?.end).sort())
  await expect(submit({...data,version:updated.version},'retry')).rejects.toThrow()
})

test('부분 연장, 미입금·중복 기간·제공 한도 초과를 구별한다',async () => {
  const {load,b,groups,lines,data,submit} = await setup()
  expect(renewal(b.terms[0],groups,12)).toBeNull()
  expect(renewal(b.terms[0],groups,1,b.terms[0].end)).toBeNull()
  await expect(submit({...data,payment:undefined})).rejects.toThrow()
  await expect(submit({...data,lines:[lines[0],lines[0]]})).rejects.toThrow()
  expect(await load()).toEqual(b)
  await submit({...data,lines:lines.slice(0,1),payment:{...data.payment,amount:4800}})
  const saved = await load()
  expect(latestTerms(saved)).toContainEqual(b.terms[1])
  expect(saved.terms).toHaveLength(3)
  expect(saved.terms[0]).toEqual(b.terms[0])
})
