import {expect,test} from 'vitest'
import {day} from '../shared/dates'
import type { Buyer } from '../features/buyers/model'
import { balance } from '../features/buyers/refunds'
import {createDemo} from './server'

async function setup() {
  const send = createDemo()
  const load = async () => (await send('/buyers?platformId=google') as Buyer[])[0]
  const buyer = await load()
  const read = async () => (await load()).payments[0]
  let key = 0
  const record = async (data:object,k=String(key++)) =>
    send(`/buyers/${buyer.id}/refunds`,{paymentId:buyer.payments[0].id,...data},'POST',k)
  return {record,read}
}

test('초대 지연 차액은 실제 발송과 연결된 약정에서만 환불할 수 있다',async () => {
  const {record,read} = await setup()
  await expect(record({version:0,action:'request',reason:'delay',due:day(),memo:'발송 기록 전'}))
    .rejects.toMatchObject({status:409})
  expect((await read()).refunds).toBeUndefined()
})

test('접수·확정은 입출금에서 제외하고 송금일에만 부분 환불을 한 번 반영한다',async () => {
  const {record,read} = await setup()
  const open = {version:0,action:'request',reason:'failure',due:day(),memo:'운영자 사유'}
  const {id} = await record(open) as {id:string}
  await expect(record({...open,version:1})).rejects.toThrow()
  const confirm = {id,version:1,action:'confirm',used:0,fee:0,amount:4800}
  await expect(record({...confirm,fee:100,loss:100,verified:true})).rejects.toThrow()
  await expect(record({...confirm,amount:7801})).rejects.toThrow()
  await record(confirm)
  expect(balance(await read())).toBe(7800)
  const sent = {id,version:2,action:'send',amount:4800,date:day(),verified:true}
  await expect(record({...sent,verified:false})).rejects.toThrow()
  const saved = await record(sent,'same')
  expect(await record(sent,'same')).toEqual(saved)
  expect(balance(await read())).toBe(3000)
  await expect(record({...sent,version:3})).rejects.toThrow()
})

test('중도 해지 공제 근거와 실제 손실을 확인하고 미확정 요청을 취소할 수 있다',async () => {
  const {record,read} = await setup()
  const {id} = await record({version:0,action:'request',reason:'cancel',due:day(),memo:'중단 요청'}) as {id:string}
  const input = {id,version:1,action:'confirm',used:4800,amount:2699,fee:301,loss:800,verified:true,basis:'확인'}
  await expect(record(input)).rejects.toThrow()
  await expect(record({...input,fee:200,amount:2800,loss:100})).rejects.toThrow()
  await expect(record({...input,fee:200,amount:2800,verified:false})).rejects.toThrow()
  await record({...input,fee:200,amount:2800})
  await record({id,version:2,action:'withdraw',memo:'철회 확인'})
  expect(balance(await read())).toBe(7800)
  expect((await read()).refunds?.[0].status).toBe('withdrawn')
})
