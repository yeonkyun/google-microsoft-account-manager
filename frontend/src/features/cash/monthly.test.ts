import {expect,test} from 'vitest'
import {createDemo} from '../../demo/server'
import {day,shiftDay,shiftMonth} from '../../shared/dates'
import type {Buyer} from '../buyers/model'
import type {Subscription} from '../subscriptions/model'
import type {Charge} from './costs'
import {monthly} from './monthly'
import {trend} from './trend'

test('선납 입금과 결제 확정은 한번씩만 세고 송금 완료일에 차액을 반영한다',async () => {
  const send = createDemo()
  const b = (await send('/buyers?platformId=google') as Buyer[])[0]
  const c = (await send('/charges?platformId=google') as Charge[])[0]
  b.payments = [{...b.payments[0],date:'2026-06-30',amount:144000,refunds:[
    {id:'r',amount:4800,status:'sent',date:'2026-07-01',due:'',memo:'',fee:0,reason:'excess',requestedAt:'',used:0},
    {id:'r2',amount:600,status:'confirmed',due:'',memo:'',fee:0,reason:'excess',requestedAt:'',used:0},
  ]}]
  const charges = [{...c,date:'2026-06-01',won:63000},{...c,id:'2',date:'2026-06-02',won:null}]
  const june = monthly('2026-06',[b],[],charges,[])
  expect(june).toMatchObject({income:144000,refund:0,expense:63000,net:81000})
  const chart = {...june,month:'2026-06',today:'2026-12-31'}
  expect(trend(chart,'월','입금').total).toBe(june.income)
  expect(trend(chart,'월','구독비')).toMatchObject({total:june.expense,pending:1})
  const refunds = trend(chart,'년','환불')
  expect(refunds.bars[5].value).toBe(june.refund)
  expect(refunds.bars[6].value).toBe(4800)
  expect(refunds.total).toBe(4800)
  expect(monthly('2026-07',[b],[],charges,[])).toMatchObject({income:0,refund:4800,net:-4800})
})

test('오늘부터 월말만 합산하고 기한 경과, 혜택 종료와 환율 미확인은 분리한다',async () => {
  const send = createDemo()
  const sub = (await send('/subscriptions?platformId=google') as Subscription[])[3]
  const nextBill = day()
  const rows = [{...sub,nextBill},{...sub,id:'a',nextBill:shiftDay(nextBill,-1)},
    {...sub,id:'b',nextBill:shiftMonth(nextBill,1)},{...sub,id:'c',nextBill,deal:'trial' as const,benefitEnd:''}]
  const read = (rate='') => monthly(nextBill.slice(0,7),[],rows,[],[{rate,currency:'JPY',date:nextBill,unit:100}])
  expect(read().unknown).toBe(1)
  expect(read().overdue.map(t => t.id)).toEqual(['a'])
  expect(read('920')).toMatchObject({forecast:9200,unknown:0,net:0})
})

test('이미 결제한 회차까지는 원화 확정 여부와 무관하게 예정과 기한 경과에서 뺀다',async () => {
  const send = createDemo()
  const row = (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const sub = {...row,start:'2025-06-01',paidThrough:'2025-07-31',nextBill:'2025-08-01'}
  const rows = [sub,{...sub,id:'late',nextBill:'2025-07-01'},{...sub,id:'new'}]
  const actual = {id:'a',subscriptionId:sub.id,platformId:sub.platformId,cost:sub.cost,name:sub.plan.name,
    currency:sub.plan.currency,due:'2025-08-01',date:'2025-08-01',won:29000}
  const pending = {...actual,id:'pending',subscriptionId:'late',won:null}
  const old = {...actual,id:'old',subscriptionId:'new',due:'2025-07-01',date:'2025-07-01'}
  const previous = {...old,id:'first',subscriptionId:sub.id}
  const data = monthly('2025-08',[],rows,[actual,pending,old,previous],[],'2025-08-01')
  expect(data).toMatchObject({overdue:[],pending:[pending],expense:29000,forecast:29000})
  expect(data.upcoming.map(item => item.s.id)).toEqual(['new'])
})
