import { day, shiftDay, shiftMonth } from '../../shared/dates'
import type { Reminder } from '../settings/reminders'
import type { Contract, SeatTier, Subscription } from './model'
import { validCost } from '../../shared/money'

export const deals = { regular:'일반', trial:'무료 체험', student:'학생 혜택' }

function difference(a:string,b:string) {
  return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12 + Number(b.slice(5,7))-Number(a.slice(5,7))
}

export function billingAnchor(s:Contract) {
  const anchor = s.billingAnchor || s.start
  if (!s.nextBill) return anchor
  const months = difference(anchor,s.nextBill)
  return months%s.cycle === 0 && shiftMonth(anchor,months) === s.nextBill ? anchor:s.nextBill
}

export function cycleAt(s:Subscription,date:string,step=1) {
  // 연간 구독의 구매자 이용료는 월 단위로 계산한다.
  const next = step === s.cycle ? billingAnchor(s) : s.start
  const adjusted = next > s.start
  const gap = Math.max(1,Math.round(difference(s.start,next)/step))
  const anchor = adjusted && date >= next ? next:s.start
  let index = Math.floor(difference(anchor,date)/step)
  if (shiftMonth(anchor,index*step) > date) index--
  if (adjusted && date < next && index >= gap) index = gap-1
  function boundary(n:number) {
    return adjusted && date < next && index+n >= gap
      ? shiftMonth(next,(index+n-gap)*step) : shiftMonth(anchor,(index+n)*step)
  }
  return { start:boundary(0), end:(months:number) => shiftDay(boundary(months),-1) }
}

export function through(s: Subscription) {
  if (s.plan.mode === 'none' || (s.deal !== 'regular' && !s.benefitEnd)) return ''
  const limit = s.maintainUntil || s.paidThrough
  return [limit,s.endsOn,s.deal === 'regular' ? '' : s.benefitEnd].filter(Boolean).sort()[0] || ''
}

export function reminderDates(s:Subscription,rules:Reminder[]) {
  return rules.filter(r => r.active && s.plan.reminderIds.includes(r.id)).flatMap(r => {
    const date = r.kind === 'billing' ? s.nextBill : r.kind === 'custom' ? s.custom[r.id] :
      (r.kind === 'trial' && s.deal === 'trial') || (r.kind === 'benefit' && s.deal === 'student') ? s.benefitEnd : ''
    if (!date || (s.endsOn && date > s.endsOn)) return []
    if (r.kind === 'billing' && s.deal !== 'regular' && s.benefitEnd && date > s.benefitEnd) return []
    return [{ id:r.id, name:r.name, date, from:shiftDay(date,-r.days) }]
  })
}

export function active(s:Subscription, today = day()) {
  return s.start <= today && (!s.endsOn || s.endsOn >= today)
}

export function shareLabel(row:Subscription, today = day()) {
  if (!active(row,today)) return row.start > today ? '시작 전':'종료'
  if (row.archived) return '보관'
  if (row.plan.workspace) return '워크스페이스'
  return row.sharing ? '공유 중':'개인'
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
