import {day,shiftDay} from '../../shared/dates'
import type {Group} from '../groups/model'
import {active,through} from '../subscriptions/calendar'
import {type Buyer,latestTerms,unpaid} from './model'
import {renewal} from './renewal'

export function inUse(b:Buyer,groups:Group[],today=day()) {
  return b.terms.filter(t => {
    if (t.canceled || today < t.start || today > t.end) return false
    const m = b.seats.find(m => m.id === t.memberId)
    if (m?.status !== 'joined') return false
    const g = groups.find(g => g.id === m.groupId)
    if (!g || g.archived || g.accountStatus !== 'active') return false
    const s = g.subscriptions.find(s => s.id === t.subscriptionId)
    return s?.sharing && s.verified && active(s,today) && through(s) >= today &&
      (s.plan.mode === 'group' || (s.plan.mode === 'member' && m.access[s.id] === 'active'))
  })
}

export function expirations(buyers:Buyer[],groups:Group[],days:number,today=day()) {
  const last = shiftDay(today,days)
  return buyers.flatMap(b => {
    const due = unpaid(b)
    return latestTerms(b).filter(t => !t.declined && t.end >= today && t.end <= last)
      .map(t => ({id:t.id,b,t,next:due.includes(t) ? null:renewal(t,groups,1)}))
  }).sort((a,b) => a.t.end.localeCompare(b.t.end) || a.b.number.localeCompare(b.b.number))
}

export type Expiration = ReturnType<typeof expirations>[number]
export const people = (rows:Expiration[]) => new Set(rows.map(r => r.b.id)).size
