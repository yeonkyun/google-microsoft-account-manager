import type { Subscription } from '../subscriptions/model'
import type { Term } from './model'
import { prorated, type Quote, quote } from './quote'

export type Adjustment = {sentOn:string;decision?:{kind:'keep'|'credit';memo:string;applied?:boolean}} & (
  {review:true;end?:string} | {review?:false;amount:number}
)

export function difference(t:Term) {
  const a = t.adjustment
  return a && !a.review ? Math.max(0,t.amount-a.amount):0
}

export function creditFor(t:Term) {
  return t.adjustment?.decision?.kind === 'credit' ? difference(t):0
}

export function invitationPrice(q:Quote,sentOn:string,subscription?:Subscription):Adjustment|undefined {
  if (sentOn === q.start) return
  if (sentOn < q.cycleStart || sentOn > q.firstEnd) {
    const next = subscription && quote(subscription,sentOn,q.months)
    return {sentOn,review:true,end:next?.end}
  }
  if (q.basis !== q.start) return
  const days = (Date.parse(sentOn)-Date.parse(q.cycleStart))/86400000
  const amount = prorated(q.monthlyWon,q.months,days)
  if (q.amount !== amount) return {sentOn,amount}
}
