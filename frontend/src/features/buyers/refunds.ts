import { day } from '../../shared/dates'
import type { BuyerRecord, Payment, Term } from './model'
import { creditFor } from './invitation'

export const reasons = {
  failure:'이용 전 공급 불가', withdrawal:'청약 철회', outage:'이용 중 장애',
  cancel:'구매자 중도 해지', excess:'초과 입금 반환', delay:'초대 지연',
}
export type Refund = {
  id:string; status:'requested'|'confirmed'|'sent'|'withdrawn'; reason:keyof typeof reasons
  requestedAt:string; due:string; memo:string; amount:number; used:number; fee:number
  date?:string; loss?:number; basis?:string; withdrawn?:string; termId?:string
}
export function pendingRefund(p:Payment) {
  return p.refunds?.find(r => r.status === 'requested' || r.status === 'confirmed')
}
export function balance(p:Payment) {
  return p.amount - (p.refunds || []).reduce((sum,r) => r.status === 'sent' ? sum+r.amount : sum,0)
}

export function refundable(b:BuyerRecord,p:Payment) {
  return balance(p)-b.terms.reduce((sum,t) => t.orderId === p.orderId ? sum+creditFor(t) : sum,0)
}

export function freeBeforeUse(t:Term) {
  return t.amount === 0 && t.start >= day()
}

export function refundedBeforeUse(b:BuyerRecord,t:Term) {
  const payment = b.payments.find(p => p.orderId === t.orderId)
  return !!payment && balance(payment) === 0 && (t.start >= day() ||
    !!payment.refunds?.some(r => r.status === 'sent' && r.reason === 'failure'))
}
