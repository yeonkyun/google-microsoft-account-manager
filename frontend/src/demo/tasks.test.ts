import {expect,test} from 'vitest'
import type {Buyer} from '../features/buyers/model'
import type {Subscription} from '../features/subscriptions/model'
import {billable} from '../features/cash/costs'
import type {Task} from '../features/dashboard/tasks'
import {createDemo} from './server'
import {tasks} from './tasks'
import {defaults} from './reminders'
import {day,shiftDay} from '../shared/dates'

test('주소 대기와 초대 만료를 구분하고 미배정과 환불 송금 기한을 먼저 보여준다',async () => {
  const send = createDemo()
  const b = (await send('/buyers?platformId=google') as Buyer[])[0]
  const first = b.seats[0]
  const list = () => tasks([],[],[b],[],[])
  first.status = 'expired'
  expect(list()).toEqual([])
  first.status = 'ready'
  first.email = ''
  expect(list().map(t => t.category)).toEqual(['초대 이메일'])
  const payment = b.payments[0]
  b.payments.push({...payment,id:'new',orderId:undefined})
  expect(list()[0].category).toBe('미배정 입금')
  payment.refunds = [{id:'r',status:'confirmed',due:day(),amount:1000,memo:'',used:0,fee:0,reason:'delay',requestedAt:new Date().toISOString()}]
  expect(list()[0]).toMatchObject({category:'환불 송금',target:`${b.contacts[0].value} (${b.number})`,
    detail:`초대 지연 (환불액 1,000원, ${payment.date} 입금분)`})
  payment.refunds[0].status = 'sent'
  expect(list().map(t => t.category)).not.toContain('환불 송금')
})

test('플랫폼과 알림별 일수에 맞춰 표시하고 미확인 비용을 유지한다',async () => {
  const send = createDemo()
  const s = (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const rules = defaults('google')
  s.nextBill = shiftDay(day(),3)
  expect(tasks([],[s],[],rules,[])).toHaveLength(1)
  rules[1].active = false
  expect(tasks([],[s],[],rules,[])).toHaveLength(0)
  const queue = await send('/tasks?platformId=google') as Task[]
  expect(queue.some(t => t.category === '청구 미확정')).toBe(true)
  expect(new Set(queue.map(t => t.id)).size).toBe(queue.length)
  expect(await send('/tasks?platformId=microsoft')).toEqual([])
})

test('0원 약정과 유료 약정을 묶으면 입금 전에는 초대가 대기 목록에 오르지 않는다',async () => {
  const send = createDemo()
  const [b] = await send('/buyers?platformId=google') as Buyer[]
  b.seats[0].status = 'ready'
  b.seats[0].email = ''
  const [payment] = b.payments
  b.payments = []
  const first = {...b.terms[0],amount:0}
  b.terms = [first,{...first,id:'paid',subscriptionId:'other',amount:4800}]
  const list = () => tasks([],[],[b],[],[]).map(t => t.category)
  expect(list()).toEqual(['입금 대기'])
  b.payments = [{...payment,amount:4800}]
  expect(list()).toEqual(['초대 이메일'])
  b.payments = []
  b.terms[1].canceled = true
  expect(list()).toEqual(['초대 이메일'])
})

test('다른 구독의 입금된 약정이 만료되면 미입금 자리의 초대 근거로 쓰지 않는다',async () => {
  const send = createDemo()
  const [b] = await send('/buyers?platformId=google') as Buyer[]
  b.seats[0].status = 'ready'
  b.seats[0].email = 'invite@example.invalid'
  const first = b.terms[0]
  b.terms = [{...first,end:shiftDay(day(),-1)},
    {...first,id:'unpaid',subscriptionId:'other',orderId:'new',amount:4800}]
  const list = () => tasks([],[],[b],[],[]).map(t => t.category)
  expect(list()).toEqual(['입금 대기'])
  b.terms[0].end = day()
  expect(list()).toEqual(['초대 대기','입금 대기'])
})

test('결제한 회차의 알림은 제거하고 청구 미확정은 유지한다',async () => {
  const send = createDemo()
  const s = (await send('/subscriptions?platformId=google') as Subscription[])[1]
  const charge = {id:'c',subscriptionId:s.id,cost:s.cost,currency:s.plan.currency,name:s.plan.name,
    platformId:s.platformId,date:day(),due:day(),won:null}
  const rules = defaults('google')
  s.nextBill = day()
  expect(tasks([],[s],[],rules,[charge]).map(t => t.category)).toEqual(['청구 미확정'])
  s.nextBill = shiftDay(day(),-1)
  expect(tasks([],[s],[],rules,[{...charge,won:29000}])).toEqual([])
})

test('공급 불가로 전액 송금한 약정은 다른 유효한 신청이 없으면 계약과 자리만 확인한다',async () => {
  const [b] = await createDemo()('/buyers?platformId=google') as Buyer[]
  const [seat] = b.seats
  seat.status = 'ready'
  seat.email = ''
  const [payment] = b.payments
  const first = {...b.terms[0],start:shiftDay(day(),-1),end:day()}
  b.terms = [first]
  const list = () => tasks([],[],[b],[],[]).map(t => t.category)
  payment.refunds = [{id:'r',status:'sent',due:day(),amount:payment.amount-1,reason:'failure',memo:'',used:0,fee:0,requestedAt:day()}]
  expect(list()).toEqual(['초대 이메일'])
  payment.refunds[0].amount = payment.amount
  expect(list()).toEqual(['계약 확인'])
  seat.email = 'seat@example.invalid'
  expect(list()).toEqual(['계약 확인'])
  b.terms.push({...first,id:'other',subscriptionId:'other',orderId:'free',amount:0})
  expect(list()).toEqual(['초대 대기'])
  b.terms[1].canceled = true
  payment.refunds[0].reason = 'withdrawal'
  expect(list()).toEqual(['초대 대기'])
  first.start = day()
  expect(list()).toEqual(['계약 확인'])
  first.canceled = true
  expect(list()).toEqual(['이용 종료'])
})

test('혜택 기한이 미확인이면 다음 결제일만 알리고 예상 구독비는 계산하지 않는다',async () => {
  const [base] = await createDemo()('/subscriptions?platformId=google') as Subscription[]
  const s = {...base,benefitEnd:'',nextBill:day()}
  const rules = defaults('google')
  const schedule = () => tasks([],[s],[],rules,[]).map(t => t.category)
  expect(billable(s)).toBe(false)
  expect(schedule()).toEqual(['다음 결제'])
  const charge = {id:'c',subscriptionId:s.id,cost:s.cost,currency:s.plan.currency,name:s.plan.name,
    platformId:s.platformId,date:day(),due:day(),won:0}
  expect(tasks([],[s],[],rules,[charge])).toEqual([])
  s.benefitEnd = shiftDay(day(),-1)
  expect(schedule()).toEqual(['학생 혜택 종료'])
  s.benefitEnd = day()
  expect(schedule()).toEqual(['다음 결제','학생 혜택 종료'])
})
