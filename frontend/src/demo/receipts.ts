import type { BuyerRecord, Payment, PaymentInput } from '../features/buyers/model'
import { ApiError } from '../shared/http/request'
import { receipt } from './transactions'

export type ReceiptInput = PaymentInput & {version:number; orderId?:string; payer:string; paymentId?:string; agreed?:boolean}

export function addReceipt(b:BuyerRecord,input:ReceiptInput) {
  const {orderId,paymentId,version} = input
  if (version !== b.version) throw new ApiError('VERSION_CONFLICT','입금 상태가 변경되었습니다. 내역을 다시 확인하세요.',409)
  const total = b.terms.filter(t => !t.canceled && t.orderId === orderId).reduce((n,t) => n+t.amount,0)
  if (orderId && (!total || b.payments.some(p => p.orderId === orderId))) {
    throw new ApiError('BILL_CLOSED','입금 대기 중인 청구만 선택하세요.',409)
  }
  let payment:Payment
  if (paymentId) {
    const previous = b.payments.find(p => p.id === paymentId)
    if (!previous || previous.orderId || previous.refunds?.some(r => r.status !== 'withdrawn') ||
      !orderId || !input.agreed || (previous.amount !== total && !input.memo?.trim())) {
      throw new ApiError('INVALID_LINK','본인의 미배정 입금과 연결 동의, 차액 처리 메모를 확인하세요.',409)
    }
    payment = previous
    if (input.memo) payment.memo = [payment.memo,input.memo.trim()].filter(Boolean).join(' · ')
  } else {
    payment = receipt(input,input.payer,orderId ? total:undefined)
    b.payments.push(payment)
  }
  if (orderId) payment.orderId = orderId
  b.events.push({ time:new Date().toISOString(),title:paymentId ? '기존 입금 연결':orderId ? '입금 확인':'미배정 입금 등록' })
  b.version++
  return {id:payment.id}
}
