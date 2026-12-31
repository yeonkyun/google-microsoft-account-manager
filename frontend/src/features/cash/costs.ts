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

export function initialRate(currency:string):Rate {
  return {currency,date:day(),unit:currency === 'JPY' ? 100:1,rate:''}
}

export function rateLabel({unit,currency,rate}:Rate) {
  const code = currency === 'JPY' ? '엔' : currency === 'USD' ? '달러' : ` ${currency}`
  const amount = rate.replace(/^(\d+)/,whole => Number(whole).toLocaleString('ko-KR')).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
  return `${unit}${code}당 ${amount ? `${amount}원` : '—'}`
}

const places = (s:string) => s.split('.')[1]?.length || 0
const round = (value:bigint,scale:bigint) => (2n*value+scale)/(2n*scale)
const ungroup = (s:string) => /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replaceAll(',',''):s

export function cardRate(foreign:string,won:string,currency:string):Rate {
  const result = initialRate(currency)
  const cost = ungroup(foreign), actual = ungroup(won)
  if (currency === 'KRW' || !validCost(cost,currency) || !Number(cost) || !validCost(actual,'KRW') || !Number(actual)) return result
  // 원화 청구액을 고시 단위로 환산한 뒤 소수 여섯 자리에서 한 번만 반올림한다.
  const scaled = BigInt(actual)*BigInt(result.unit)*10n**BigInt(6+places(cost))
  const value = round(scaled,BigInt(cost.replace('.','')))
  if (value === 0n || value >= 10n**16n) return result
  const digits = value.toString().padStart(7,'0')
  result.rate = `${digits.slice(0,-6)}.${digits.slice(-6)}`.replace(/\.?0+$/,'')
  return result
}

export function estimate(cost:string,currency:string,rate?:Rate) {
  if (!validCost(cost,currency)) return null
  if (currency === 'KRW' || !Number(cost)) return Number(cost)
  if (!rate || rate.currency !== currency || !validDay(rate.date) || rate.date > day() ||
      ![1,100,1000].includes(rate.unit) || !/^\d{1,10}(\.\d{1,6})?$/.test(rate.rate) || !Number(rate.rate)) return null
  const scale = 10n**BigInt(places(rate.rate)+places(cost))*BigInt(rate.unit)
  const value = BigInt(cost.replace('.',''))*BigInt(rate.rate.replace('.',''))
  const amount = Number(round(value,scale))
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
