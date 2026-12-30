import { type BuyerRecord, latestTerms, type Receipt, unpaid } from '../features/buyers/model'
import { type Extension, renewal } from '../features/buyers/renewal'
import type { Group } from '../features/groups/model'
import { ApiError } from '../shared/http/request'
import { recordPayment } from './receipts'

export type RenewalInput = { version:number;lines:Extension[];payment?:Receipt }

export function renew(b:BuyerRecord,groups:Group[],input:RenewalInput) {
  const {lines,payment,version} = input
  const invalid = new ApiError('QUOTE_CHANGED','이용 기간과 금액, 공유 상태 및 입금 내역을 다시 확인하세요.',409)
  if (version !== b.version || !lines.length || new Set(lines.map(l => l.previous)).size !== lines.length) throw invalid
  const current = latestTerms(b)
  const due = unpaid(b)
  const orderId = crypto.randomUUID()
  const terms = lines.map(line => {
    const last = current.find(t => t.id === line.previous)
    const expected = last && renewal(last,groups,line.months,line.start)
    if (!last || due.includes(last) || !expected || expected.end !== line.end || expected.amount !== line.amount ||
        expected.name !== line.name || !groups.some(g => g.members.some(m => m.id === last.memberId && m.buyerId === b.id))) throw invalid
    return {id:crypto.randomUUID(),orderId,memberId:last.memberId,subscriptionId:last.subscriptionId,...expected}
  })
  const total = terms.reduce((sum,t) => sum+t.amount,0)
  if (!Number.isSafeInteger(total) || (!payment && total > 0) || (payment && !total)) throw invalid
  if (payment) {
    recordPayment(b,payment,orderId,total)
    if ('paymentId' in payment) b.events.push({time:new Date().toISOString(),title:'기존 입금 연결'})
  }
  for (const line of terms) {
    const decision = current.find(t => t.id === line.previous)?.adjustment?.decision
    if (line.credit && decision) decision.applied = true
  }
  b.terms.push(...terms)
  b.events.push({ time:new Date().toISOString(), title:`${terms.map(t => t.name).join(' · ')} 연장 확정` })
  b.version++
  return {id:b.id,orderId}
}
