import {expect,test} from 'vitest'
import type {Subscription} from '../features/subscriptions/model'
import {day,shiftDay} from '../shared/dates'
import {exportRows} from './export'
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

test('구독 내보내기에 시작일과 종료일, 보관 여부, 워크스페이스를 반영한다',async () => {
  const [base] = await createDemo()('/subscriptions?platformId=google') as Subscription[]
  const today = day()
  const active = {...base,start:today,endsOn:today,sharing:true}
  const workspace = {...active,sharing:false,plan:{...base.plan,workspace:true}}
  const rows = [
    {...base,id:'future',start:shiftDay(today,1),sharing:true},
    {...base,id:'ended',endsOn:shiftDay(today,-1),sharing:true,archived:true,deleted:true},
    {...workspace,id:'archived',archived:true},
    {...workspace,id:'team'},
    {...active,id:'shared'},
    {...active,id:'personal',sharing:false},
  ]
  const input = {kind:'subscriptions' as const,platformId:'google',ids:rows.map(row => row.id),columns:['공유']}
  expect(exportRows(input,'export/google/subscriptions',[],rows,[],[])).toEqual([
    ['공유'],['시작 전'],['종료'],['보관'],['워크스페이스'],['공유 중'],['개인'],
  ])
})
