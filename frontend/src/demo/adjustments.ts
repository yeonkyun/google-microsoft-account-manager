import { type BuyerRecord, latestTerms } from '../features/buyers/model'
import { difference } from '../features/buyers/invitation'
import { pendingRefund, refundable } from '../features/buyers/refunds'
import { ApiError } from '../shared/http/request'

export type AdjustmentInput = { version:number; termId:string; kind:'credit'|'keep'|'reopen'; agreed:boolean; memo:string }

export function adjust(b:BuyerRecord,{version,termId,kind,agreed,memo}:AdjustmentInput) {
  const t = b.terms.find(t => t.id === termId && !t.canceled)
  const invalid = new ApiError('CHECK_ADJUSTMENT','차액과 합의 내용, 연장 및 환불 내역을 다시 확인하세요.',409)
  if (version !== b.version || !t?.adjustment || !memo?.trim() || !agreed) throw invalid
  const a = t.adjustment
  const payment = b.payments.find(p => p.orderId === t.orderId)
  if (payment?.refunds?.some(r => r.termId === t.id && r.status !== 'withdrawn')) throw invalid
  if (kind === 'reopen') {
    if (!a.decision || a.decision.applied || (a.decision.kind === 'credit' && !latestTerms(b).includes(t))) throw invalid
    delete a.decision
  } else {
    if (a.decision || !['credit','keep'].includes(kind)) throw invalid
    if (kind === 'credit' && (!payment || pendingRefund(payment) || difference(t) <= 0 ||
      difference(t) > refundable(b,payment) || !latestTerms(b).includes(t) || t.declined)) throw invalid
    a.decision = {kind,memo:memo.trim()}
  }
  const label = {credit:'다음 연장 차감',keep:'협의 완료',reopen:'처리 결정 취소'}[kind]
  b.events.push({time:new Date().toISOString(),title:`${t.name} 초대 차액 ${label} (${memo.trim()})`})
  b.version++
  return {version:b.version}
}
