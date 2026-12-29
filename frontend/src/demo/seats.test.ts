import { expect, test } from 'vitest'
import { counts, type Staff } from '../features/subscriptions/seats'
import { saveStaff } from './seats'
import { createSubscriptions } from './subscriptions'

const tier = { id:'a', name:'Standard', count:5, cost:'20' }
const team = Array.from({length:5},(_,i):Staff => ({
  id:String(i), label:'예시', role:'팀원', email:`staff${i}@example.invalid`,
  pending:i === 3, tierId:i === 4 ? '':'a',
}))

test('수락 기준과 발송 기준의 공급사 잔여는 다르고 내부 확보는 중복되지 않는다',() => {
  expect(counts(tier,team,'accept')).toMatchObject({ provider:2, available:1 })
  expect(counts(tier,team,'send')).toMatchObject({ provider:1, available:1 })
  expect(counts(tier,team).available).toBeNull()
  expect(counts({...tier,count:3},team,'accept').available).toBeNull()
})

test('미배정·대기·수락을 구분하고 초과 배정과 오래된 변경을 막는다',() => {
  const row = { ...createSubscriptions()[0], tiers:[{...tier,count:4}], workspaceName:'테스트', team:structuredClone(team) }
  expect(() => saveStaff(row,{...team[4],version:0,tierId:'a'})).toThrow()
  saveStaff(row,{...team[3],version:0,pending:false})
  expect(counts(tier,row.team).available).toBe(1)
  expect(() => saveStaff(row,{...team[0],version:0,remove:true})).toThrow()
  saveStaff(row,{...team[3],version:1,remove:true})
  expect(row.team).toHaveLength(4)
})
