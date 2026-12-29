import { day } from '../../shared/dates'
import { won } from '../../shared/money'
import type { Member } from '../groups/model'
import type { Quote } from './quote'
import type { Refund } from './refunds'
import type { Adjustment } from './invitation'

export type Contact = { id:string; channelId:string; value:string }
export type Term = {
  id:string; orderId:string; memberId:string; subscriptionId:string; name:string
  start:string; end:string; monthlyWon:number; amount:number
  quote?:Quote
  adjustment?:Adjustment
  originalEnd?:string; declined?:boolean; canceled?:boolean; previous?:string
}
export type PaymentInput = { amount:number; date:string; memo:string }
export type Receipt = (PaymentInput & {payer:string}) | {paymentId:string; agreed:boolean; memo:string}
export type Enrollment = {
  groupId:string; version:number; platformId:string; buyerId?:string; confirmed?:boolean
  contact?:Pick<Contact,'channelId'|'value'>; payer:string; email:string; lines:Quote[]; payment?:PaymentInput
}
export type Payment = PaymentInput & { id:string; orderId?:string; payer:string; confirmedAt?:string; refunds?:Refund[] }
export function canLink(p:Payment) {
  return !p.orderId && !p.refunds?.some(r => r.status !== 'withdrawn')
}
export type BuyerRecord = {
  id:string; number:string; platformId:string; version:number
  contacts:Contact[]; payer:string; memo:string; events:{time:string; title:string}[]
  terms:Term[]; payments:Payment[]
}
export type Buyer = Omit<BuyerRecord,'contacts'> & {
  contacts:(Contact & { channel:string })[]
  seats:(Member & { groupId:string; group:string })[]
}

export function matches(b:Buyer,query:string) {
  const base = [b.number,b.payer,b.memo,...b.contacts.flatMap(c => [c.value,c.channel]),
    ...b.seats.flatMap(m => [m.email,...m.events.flatMap(e => [e.email,e.previous])]),
    ...b.terms.map(t => t.name)].join(' ')
  const lower = (text:string) => text.toLowerCase().replaceAll(',','')
  const terms = lower(query).trim().split(/\s+/)
  return [base,...b.payments.map(p => {
    const [,month,date] = p.date.split('-')
    return `${base} ${p.payer} ${won(p.amount)} ${p.date} ${Number(month)}월 ${Number(date)}일`
  })].some(text => terms.every(token => lower(text).includes(token)))
}

export function latestTerms(b:BuyerRecord) {
  const bySeat = new Map<string,Term>()
  for (const t of b.terms) {
    if (t.canceled) continue
    const key = `${t.memberId}/${t.subscriptionId}`
    if ((bySeat.get(key)?.end || '') < t.end) bySeat.set(key,t)
  }
  return [...bySeat.values()].sort((a,b) => a.end.localeCompare(b.end))
}

export function currentTerms(b:BuyerRecord,today=day()) {
  return latestTerms(b).filter(t => t.end >= today)
}

export function unpaid(b:BuyerRecord) {
  const paid = new Set(b.payments.map(p => p.orderId))
  return b.terms.filter(t => !t.canceled && t.amount > 0 && !paid.has(t.orderId))
}
