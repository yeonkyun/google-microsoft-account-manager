import {day,shiftDay} from '../../shared/dates'
import {cycleAt} from '../subscriptions/calendar'
import {validCost} from '../../shared/money'
import {validDay} from '../buyers/quote'
import type {Subscription} from '../subscriptions/model'

export type Rate = {currency:string; date:string; unit:number; rate:string}
export type Charge = {
  id:string; subscriptionId:string; platformId:string; name:string; currency:string; cost:string
  due:string; date:string; rate?:Rate; won:number|null
}

export function estimate(cost:string,currency:string,rate?:Rate) {
  if (!validCost(cost,currency)) return null
  if (currency === 'KRW' || !Number(cost)) return Number(cost)
  if (!rate || rate.currency !== currency || !validDay(rate.date) || rate.date > day() ||
      ![1,100,1000].includes(rate.unit) || !/^\d{1,10}(\.\d{1,6})?$/.test(rate.rate) || !Number(rate.rate)) return null
  const places = (s:string) => s.split('.')[1]?.length || 0
  const scale = 10n**BigInt(places(rate.rate)+places(cost))*BigInt(rate.unit)
  const value = BigInt(cost.replace('.',''))*BigInt(rate.rate.replace('.',''))
  const amount = Number((2n*value+scale)/(2n*scale))
  return Number.isSafeInteger(amount) ? amount:null
}

export function following(s:Subscription) {
  return shiftDay(cycleAt(s,s.nextBill,s.cycle).end(1),1)
}

export function previousBill(s:Subscription) {
  return s.nextBill > s.start ? cycleAt(s,shiftDay(s.nextBill,-1),s.cycle).start:s.start
}

export function alreadyRecorded(s:Subscription,due:string,charges:Charge[]) {
  if (!validDay(due)) return false
  const period = cycleAt(s,due,s.cycle)
  const end = period.end(1)
  return charges.some(c => c.subscriptionId === s.id && c.due >= period.start && c.due <= end)
}

export function lastChargedDues(charges:Charge[]) {
  const last = new Map<string,string>()
  for (const c of charges) if (c.due > (last.get(c.subscriptionId) || '')) last.set(c.subscriptionId,c.due)
  return last
}

export function billable(s:Subscription,lastDue='') {
  return s.nextBill > lastDue && !s.deleted && (!s.endsOn || s.nextBill <= s.endsOn) &&
    (s.deal === 'regular' || s.nextBill <= s.benefitEnd)
}
