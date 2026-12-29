import { day, shiftDay, shiftMonth } from '../../shared/dates'
import type { Reminder } from '../settings/reminders'
import type { Contract, SeatTier, Subscription } from './model'
import { validCost } from '../../shared/money'

export const deals = { regular:'일반', trial:'무료 체험', student:'학생 혜택' }

function difference(a:string,b:string) {
  return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12 + Number(b.slice(5,7))-Number(a.slice(5,7))
}

export function cycleAt(s:Subscription,date:string) {
  // 결제처의 다음 갱신일이 계산값과 다르면 그 날짜부터 새 기준을 적용한다.
  const next = s.cycle === 1 && s.nextBill > s.start ? s.nextBill : ''
  const gap = next ? difference(s.start,next) : 0
  const adjusted = next && shiftMonth(s.start,gap) !== next
  const anchor = adjusted && date >= next ? next:s.start
  let index = difference(anchor,date)
  if (shiftMonth(anchor,index) > date) index--
  if (adjusted && date < next && index >= gap) index = Math.max(0,gap-1)
  function boundary(n:number) {
    return adjusted && date < next && index+n >= Math.max(1,gap)
      ? shiftMonth(next,index+n-Math.max(1,gap)) : shiftMonth(anchor,index+n)
  }
  return { start:boundary(0), end:(months:number) => shiftDay(boundary(months),-1) }
}

export function through(s: Contract) {
  if (s.deal !== 'regular' && !s.benefitEnd) return ''
  const limit = [s.maintainUntil, s.paidThrough].sort()[1]
  return [limit,s.endsOn,s.deal === 'regular' ? '' : s.benefitEnd].filter(Boolean).sort()[0] || ''
}

export function reminderDates(s:Subscription,rules:Reminder[]) {
  return rules.filter(r => r.active && s.plan.reminderIds.includes(r.id)).flatMap(r => {
    const date = r.kind === 'billing' ? s.nextBill : r.kind === 'custom' ? s.custom[r.id] :
      (r.kind === 'trial' && s.deal === 'trial') || (r.kind === 'benefit' && s.deal === 'student') ? s.benefitEnd : ''
    if (!date || (s.endsOn && date > s.endsOn)) return []
    return [{ id:r.id, name:r.name, date, from:shiftDay(date,-r.days) }]
  })
}

export function active(s:Subscription, today = day()) {
  return s.start <= today && (!s.endsOn || s.endsOn >= today)
}

export function seatCost(tiers:SeatTier[], currency:string) {
  if (!tiers.length || tiers.some(t => !validCost(t.cost,currency) || !Number.isSafeInteger(t.count) || t.count < 1)) return ''
  const places = new Intl.NumberFormat('en',{ style:'currency',currency }).resolvedOptions().maximumFractionDigits ?? 0
  const total = tiers.reduce((sum,tier) => {
    const [whole,part = ''] = tier.cost.split('.')
    return sum + BigInt(whole + part.padEnd(places,'0'))*BigInt(tier.count)
  },0n)
  const digits = String(total).padStart(places+1,'0')
  return places ? `${digits.slice(0,-places)}.${digits.slice(-places)}` : digits
}
