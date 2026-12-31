import {day} from '../../shared/dates'
import type {Buyer} from '../buyers/model'
import type {Subscription} from '../subscriptions/model'
import {type Rate,type Charge,billable,estimate,lastChargedDues} from './costs'

export type Transaction = {
  id:string; date:string; type:'입금'|'환불'|'구독비'; target:string; value:number; status:string; path:string
}

export function monthly(month:string,buyers:Buyer[],subs:Subscription[],charges:Charge[],rates:Rate[],today=day()) {
  const rows:Transaction[] = []
  const owners = new Map(subs.map(s => [s.id,s]))
  const pending = charges.filter(c => c.won === null && c.date.startsWith(month))
  for (const b of buyers) {
    for (const p of b.payments) {
      const path = `/buyers/${b.id}`
      const target = `${b.contacts[0]?.value || b.number} (입금자 ${p.payer})`
      if (p.date.startsWith(month)) rows.push({id:`p-${p.id}`,date:p.date,type:'입금',target,path,value:p.amount,
        status:p.orderId ? '확인 완료':'미배정'})
      for (const r of p.refunds || []) {
        if (r.status === 'sent' && r.date?.startsWith(month)) rows.push({
          id:`r-${r.id}`,date:r.date,type:'환불',target,path,value:-r.amount,status:'송금 완료',
        })
      }
    }
  }
  for (const c of charges) {
    if (c.won === null || !c.date.startsWith(month)) continue
    const owner = owners.get(c.subscriptionId)
    rows.push({id:`c-${c.id}`,date:c.date,type:'구독비',target:owner?.email || c.name,value:-c.won,status:'청구 확정',
      path:owner ? `/subscriptions/${owner.id}`:''})
  }
  rows.sort((a,b) => b.date.localeCompare(a.date))
  const total = (type:Transaction['type']) => Math.abs(rows.reduce((n,r) => r.type === type ? n+r.value:n,0))
  const income = total('입금'),refund = total('환불'),expense = total('구독비')
  const lastDue = lastChargedDues(charges)
  const scheduled = subs.filter(s => billable(s,lastDue.get(s.id))).sort((a,b) => a.nextBill.localeCompare(b.nextBill))
  const overdue = scheduled.filter(s => s.nextBill < today)
  const upcoming = scheduled.filter(s => s.nextBill >= today && s.nextBill.startsWith(month)).map(s => {
    const rate = rates.find(r => r.currency === s.plan.currency)
    return {s,rate,value:estimate(s.cost,s.plan.currency,rate)}
  })
  const forecast = upcoming.reduce((n,t) => n+(t.value ?? 0),0)
  const unknown = upcoming.filter(t => t.value === null).length
  return {rows,income,refund,expense,net:income-refund-expense,upcoming,overdue,forecast,unknown,pending}
}
