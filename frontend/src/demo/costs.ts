import {day,shiftDay} from '../shared/dates'
import {validCost} from '../shared/money'
import {ApiError} from '../shared/http/request'
import {validDay} from '../features/buyers/quote'
import {type Charge,alreadyRecorded,billable,estimate,following} from '../features/cash/costs'
import {billingAnchor} from '../features/subscriptions/calendar'
import type {Contract,Subscription} from '../features/subscriptions/model'

type ChargeInput = Charge & {version:number}

export function createCharges(subs:Subscription[]):Charge[] {
  return [3,4,5].map(id => {
    const s = subs[id-1]
    const date = day()
    return {id:String(id),platformId:s.platformId,subscriptionId:s.id,name:s.plan.name,currency:s.plan.currency,
      due:s.start,date,cost:s.cost,won:id === 4 ? null:Number(s.cost),
      rate:id === 4 ? {currency:'JPY',unit:100,rate:'920',date}:undefined}
  })
}

export function recordCharge(charges:Charge[],subs:Subscription[],contracts:Contract[],body:object) {
  const {id,subscriptionId,version,due,date,cost,rate,won} = body as ChargeInput
  const conflict = new ApiError('CHARGE_CONFLICT','이미 처리했거나 구독이 변경됐습니다. 내역을 다시 확인하세요.',409)
  const invalid = new ApiError('INVALID_COST','대상 회차, 결제일, 원화 금액과 환율을 확인하세요.',400)
  if (won !== null && (!Number.isSafeInteger(won) || won < 0)) throw invalid
  if (id) {
    const charge = charges.find(c => c.id === id)
    if (!charge || charge.won !== null) throw conflict
    if (won === null) throw invalid
    charge.won = won
    return structuredClone(charge)
  }
  const s = subs.find(item => item.id === subscriptionId)
  const record = contracts.find(item => item.id === subscriptionId)
  if (!s || s.deleted || !record || version !== s.version || alreadyRecorded(s,due,charges)) throw conflict
  const {currency,name} = s.plan
  if (!validDay(date) || date > day() || !validDay(due) || due < s.start || due > (s.nextBill || day()) ||
      (s.endsOn && due > s.endsOn) || !validCost(cost,currency) || (rate && estimate(cost,currency,rate) === null)) throw invalid
  const saved = {id:crypto.randomUUID(),platformId:s.platformId,subscriptionId,name,currency,cost,due,date,rate,won}
  if (due === s.nextBill) {
    const next = following(s)
    record.billingAnchor = billingAnchor(s)
    record.nextBill = next
    if (billable(s)) {
      const end = [shiftDay(next,-1),s.endsOn,s.benefitEnd].filter(Boolean).sort()[0]
      if (record.paidThrough < end) record.paidThrough = end
    }
    record.version++
  }
  charges.unshift(saved)
  return structuredClone(saved)
}
