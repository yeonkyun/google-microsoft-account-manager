import { shiftDay, shiftMonth } from '../../shared/dates'
import { type Group, occupied, vacancies } from '../groups/model'
import { through } from '../subscriptions/calendar'
import type { Plan, Subscription } from '../subscriptions/model'

function difference(a:string,b:string) {
  return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12 + Number(b.slice(5,7))-Number(a.slice(5,7))
}

export function validDay(value:string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && shiftDay(value,0) === value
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

export function quote(s:Subscription,date:string,months:number,basis=date) {
  if (!validDay(date) || date < s.start || !Number.isInteger(months) || months < 1 || months > 12) return null
  const period = cycleAt(s,date)
  const firstEnd = period.end(1)
  if (basis !== 'full' && (!validDay(basis) || basis < period.start || basis > firstEnd)) return null
  const limit = through(s)
  if (limit < firstEnd) return null
  const count = limit < period.end(months) ? 1:months
  const days = basis === 'full' ? 0 : (Date.parse(basis)-Date.parse(period.start))/86400000
  const monthlyWon = s.plan.monthlyWon
  const base = monthlyWon*count
  if (!Number.isSafeInteger(monthlyWon) || monthlyWon < 0 || !Number.isSafeInteger(base)) return null
  const amount = Number((BigInt(monthlyWon)*BigInt(30*count-Math.min(30,days))+15n)/30n)
  return { subscriptionId:s.id, name:s.plan.name, start:date, end:period.end(count), months:count,
    firstEnd, cycleStart:period.start, basis, days, monthlyWon, base, deduction:base-amount, amount }
}

export type Quote = NonNullable<ReturnType<typeof quote>>

export function firstPlan(plans:Plan[],groups:Group[]) {
  const open = new Set(groups.flatMap(g => g.subscriptions.filter(s => vacancies(g,s.id).count).map(s => s.planId)))
  return plans.find(p => open.has(p.id))?.id || plans[0]?.id || ''
}

export function candidates(groups:Group[],planId:string,date:string,months:number) {
  return groups.flatMap(group => group.subscriptions.filter(s => s.plan.id === planId).map(sub => {
    const vacancy = vacancies(group,sub.id,date)
    const price = quote(sub,date,months)
    const count = price ? vacancy.count:0
    const partial = price && price.months < months
    const covered = price && price.end <= sub.paidThrough
    const rank = !count ? 3:partial ? 2:covered ? 0:1
    const used = new Set(occupied(group).map(m => m.slot))
    const released = new Map<number,string>()
    for (const m of group.members) {
      const time = m.events.at(-1)?.time
      if (m.status === 'released' && !used.has(m.slot) && time && time > (released.get(m.slot) || '')) released.set(m.slot,time)
    }
    const since = [...released.values()].sort()[0] || 'z'
    const reason = !vacancy.count ? vacancy.reason: !price ? '제공 기한 확인'
      : partial ? '첫 회차만 가능':covered ? '결제 확보':'갱신 필요'
    return { id:sub.id, group, sub, count, price, reason, rank, since }
  })).sort((a,b) => a.rank-b.rank || (b.price?.firstEnd || '').localeCompare(a.price?.firstEnd || '') || a.since.localeCompare(b.since))
}
