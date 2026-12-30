import { shiftDay } from '../../shared/dates'
import { type Group, occupied } from '../groups/model'
import type { Term } from './model'
import { quote } from './quote'
import { creditFor } from './invitation'

export function renewal(t:Term,groups:Group[],months:number,start = shiftDay(t.end,1)) {
  const group = groups.find(g => occupied(g).some(m => m.id === t.memberId))
  const sub = group?.subscriptions.find(s => s.id === t.subscriptionId)
  if (t.declined || t.canceled || !group || group.archived || group.accountStatus !== 'active' || !sub?.verified || !sub.sharing || start <= t.end) return null
  const q = quote(sub,start,months,'full')
  const credit = t.adjustment?.decision?.applied ? 0:creditFor(t)
  if (!q || q.months !== months || credit > q.amount) return null
  return {previous:t.id,start:q.start,end:q.end,amount:q.amount-credit,credit,months,monthlyWon:q.monthlyWon,name:q.name}
}
export type Extension = NonNullable<ReturnType<typeof renewal>>
