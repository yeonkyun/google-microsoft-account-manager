import { shiftDay } from '../../shared/dates'
import { type Group, occupied, vacancies } from '../groups/model'
import { cycleAt, through } from '../subscriptions/calendar'
import type { Plan, Subscription } from '../subscriptions/model'

export function validDay(value:string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && shiftDay(value,0) === value
}

export function prorated(monthlyWon:number,months:number,days:number) {
  return Number((BigInt(monthlyWon)*BigInt(30*months-Math.min(30,days))+15n)/30n)
}

export function quote(s:Subscription,date:string,months:number,basis=date) {
  if (!validDay(date) || date < s.start || !Number.isInteger(months) || months < 1 || months > 12) return null
  const period = cycleAt(s,date)
  const firstEnd = period.end(1)
  if (basis !== 'full' && (!validDay(basis) || basis < period.start || basis > firstEnd)) return null
  const limit = through(s)
  if (limit < firstEnd) return null
  let count = months
  while (count > 1 && limit < period.end(count)) count--
  const days = basis === 'full' ? 0 : (Date.parse(basis)-Date.parse(period.start))/86400000
  const monthlyWon = s.plan.monthlyWon
  const base = monthlyWon*count
  if (!Number.isSafeInteger(monthlyWon) || monthlyWon < 0 || !Number.isSafeInteger(base)) return null
  const amount = prorated(monthlyWon,count,days)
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
      : partial ? `${price.months}개월 가능`:covered ? '결제 확보':'갱신 필요'
    return { id:sub.id, group, sub, count, price, reason, rank, since }
  })).sort((a,b) => a.rank-b.rank || (b.price?.firstEnd || '').localeCompare(a.price?.firstEnd || '') || a.since.localeCompare(b.since))
}
