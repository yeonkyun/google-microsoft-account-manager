import type { PaymentInput } from '../features/buyers/model'
import { validDay } from '../features/buyers/quote'
import { day } from '../shared/dates'
import { ApiError } from '../shared/http/request'

export function transactionLog() {
  const results = new Map<string,{body:string;value:object}>()
  return (path:string,key:string|undefined,input:unknown,apply:() => object) => {
    if (!key) throw new ApiError('REQUEST_KEY','요청 키가 없습니다.',400)
    const id = `${path}:${key}`
    const previous = results.get(id)
    const body = JSON.stringify(input)
    if (previous && previous.body !== body) {
      throw new ApiError('REQUEST_KEY_REUSED','다른 내용으로 저장한 요청입니다. 기존 기록을 확인하세요.',409)
    }
    if (!previous) results.set(id,{body,value:apply()})
    return structuredClone(results.get(id)?.value)
  }
}

export function receipt(data:PaymentInput,payer:string,total?:number) {
  const { amount,date } = data
  if (!Number.isSafeInteger(amount) || amount <= 0 || !payer.trim() || !validDay(date) || date > day() ||
    (total !== undefined && total !== amount && !data.memo.trim())) {
    throw new ApiError('INVALID_PAYMENT','실제 입금일과 금액을 확인하고 차이가 있으면 메모를 남기세요.',400)
  }
  return { id:crypto.randomUUID(),amount,date,payer:payer.trim(),memo:data.memo.trim(),confirmedAt:new Date().toISOString() }
}
