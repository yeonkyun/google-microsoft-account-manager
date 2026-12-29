import {day,shiftMonth} from '../../shared/dates'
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
  const months = (Number(s.nextBill.slice(0,4))-Number(s.start.slice(0,4)))*12+
    Number(s.nextBill.slice(5,7))-Number(s.start.slice(5,7))
  return shiftMonth(s.start,months) === s.nextBill ? shiftMonth(s.start,months+s.cycle) : shiftMonth(s.nextBill,s.cycle)
}

export function billable(s:Subscription) {
  return !!s.nextBill && !s.archived && (!s.endsOn || s.nextBill <= s.endsOn) &&
    (s.deal === 'regular' || s.nextBill <= s.benefitEnd)
}
