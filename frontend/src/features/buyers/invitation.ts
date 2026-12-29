import type { Subscription } from '../subscriptions/model'
import { prorated, type Quote, quote } from './quote'

export type Adjustment = {sentOn:string} & (
  {review:true;end?:string} | {review?:false;amount:number}
)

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
