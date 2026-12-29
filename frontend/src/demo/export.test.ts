import {expect,test} from 'vitest'
import {day} from '../shared/dates'
import {createDemo} from './server'
import type {Sheet} from '../shared/spreadsheet'

test('본인 재확인 후 선택한 열과 행만 한 번 조회하고 범위가 다른 요청을 거부한다',async () => {
  const send = createDemo()
  const payload = {kind:'accounts',platformId:'google',ids:['2','1'],columns:['계정 이메일','계정 상태']}
  const read = async (changes={}) => send('/exports',{...payload,...changes}) as Promise<Sheet>
  const confirm = () => send('/session/confirm',{action:'export',target:'google/accounts'})
  await expect(read()).rejects.toThrow()
  await confirm()
  expect(await read()).toEqual([payload.columns,['orbit.002@example.invalid','정상'],['orbit.001@example.invalid','정상']])
  await expect(read()).rejects.toThrow()
  for (const changes of [{ids:['1','1']},{ids:['archive-0']},{platformId:'microsoft'},{columns:['추가 열']},{ids:[]}]) {
    await confirm()
    await expect(read(changes)).rejects.toThrow()
  }
})

test('기록한 결제만 정산 파일로 선택하고 다른 달의 거래를 섞지 않는다',async () => {
  const send = createDemo()
  const payload = {kind:'cash',platformId:'google',ids:['c-3'],columns:['거래일','구분','거래 금액'],month:day().slice(0,7)}
  const confirm = () => send('/session/confirm',{action:'export',target:'google/cash'})
  await confirm()
  expect(await send('/exports',payload)).toEqual([payload.columns,[day(),'구독비',-9500]])
  await confirm()
  await expect(send('/exports',{...payload,month:'2000-01'})).rejects.toThrow()
})
