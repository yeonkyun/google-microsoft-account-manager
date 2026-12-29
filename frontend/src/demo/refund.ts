import {day} from '../shared/dates'
import {ApiError} from '../shared/http/request'
import type {BuyerRecord} from '../features/buyers/model'
import {pendingRefund, reasons, type Refund, refundable} from '../features/buyers/refunds'
import { difference } from '../features/buyers/invitation'
import {validDay} from '../features/buyers/quote'

export type RefundInput = Refund & { paymentId:string; version:number; action:string; verified?:boolean }
const money = (n:number) => Number.isSafeInteger(n) && n >= 0

export function refund(b:BuyerRecord,input:RefundInput) {
  const p = b.payments.find(p => p.id === input.paymentId)
  if (!p || input.version !== b.version) throw new ApiError('VERSION_CONFLICT','입금·환불 내역을 다시 확인하세요.',409)
  const invalid = new ApiError('INVALID_REFUND','환불 상태, 금액과 처리 날짜를 확인하세요.',400)
  const time = new Date().toISOString()
  const remaining = refundable(b,p)
  let r = pendingRefund(p)
  let title = '환불 접수'
  if (input.action === 'request') {
    const { reason,due,memo } = input
    if (remaining <= 0 || r || !Object.hasOwn(reasons,reason) || !memo?.trim() || !validDay(due)) throw invalid
    const changes = b.terms.filter(t => t.orderId === p.orderId && !t.canceled && t.adjustment)
    const term = changes.find(t => t.id === input.termId)
    if (reason === 'delay' && changes.length && (!term || term.adjustment?.decision || !difference(term) ||
      difference(term) > remaining || p.refunds?.some(previous => previous.termId === term.id && previous.status !== 'withdrawn'))) {
      throw new ApiError('ALREADY_HANDLED','초대 차액과 기존 처리 내역을 확인하세요.',409)
    }
    const target = reason === 'delay' ? term : undefined
    r = { id:crypto.randomUUID(),status:'requested',reason,requestedAt:time,due,memo:memo.trim(),
      amount:target ? difference(target) : 0, termId:target?.id,used:0,fee:0 }
    p.refunds ??= []
    p.refunds.push(r)
  } else if (!r || input.id !== r.id) throw invalid
  else if (input.action === 'withdraw' && input.memo?.trim()) {
    r.status = 'withdrawn'
    r.withdrawn = input.memo.trim()
    title = '환불 요청 철회'
  } else if (input.action === 'confirm' && r.status === 'requested') {
    const {used,amount,fee,loss=0,basis} = input
    if (![used,amount,fee,loss].every(money) || !amount || amount+fee+used > remaining ||
      (r.termId && r.amount !== amount)) throw invalid
    if (fee && (r.reason !== 'cancel' || !input.verified || !basis?.trim() || fee > loss || fee > Math.floor((remaining-used)/10))) {
      throw new ApiError('INVALID_DEDUCTION','공제 근거, 확인한 손실과 내부 한도를 확인하세요.',400)
    }
    Object.assign(r,{status:'confirmed',used,amount,fee,loss,basis})
    title = '환불 금액 확정'
  } else if (input.action === 'send' && r.status === 'confirmed') {
    const {date,amount} = input
    if (!input.verified || !date || !validDay(date) || date > day() || date < p.date ||
      amount !== r.amount || amount > remaining) throw invalid
    r.date = date
    r.status = 'sent'
    title = '환불 송금 확인'
  } else throw invalid
  b.events.push({time,title})
  b.version++
  return {id:r.id}
}
