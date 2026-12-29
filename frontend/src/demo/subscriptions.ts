import type { Account } from '../features/accounts/model'
import { active } from '../features/subscriptions/calendar'
import { type Plan, planName, type Subscription } from '../features/subscriptions/model'
import { day, shiftDay, shiftMonth } from '../shared/dates'

export type Contract = Omit<Subscription,'email' | 'plan' | 'archived'>

export function createSubscriptions():Contract[] {
  const today = day()
  return Array.from({ length:19 },(_,i) => {
    const accountId = String(i < 16 ? i+1 : i-15)
    const planId = String(i < 16 ? i%5+1 : 3+(i-16))
    const deal = i === 0 ? 'student' : i === 7 ? 'trial' : 'regular'
    const nextBill = shiftDay(today,i === 0 ? 8 : i+1)
    return {
      id: String(i+1), version:0, platformId:'google', accountId, planId,
      start:shiftMonth(nextBill,-(i === 14 ? 12 : 1)), nextBill, paidThrough:shiftDay(nextBill,-1),
      maintainUntil:shiftDay(shiftMonth(nextBill,6),-1), endsOn:'', cycle:i === 14 ? 12 : 1,
      cost:deal === 'regular' ? ['2900','29000','9500','1000','9500'][Number(planId)-1] : '0',
      deal, benefitEnd:deal === 'regular' ? '' : shiftDay(today,i === 0 ? 28 : 7), custom:{},
      sharing:i%4 !== 3, verified:i%4 !== 3 && i !== 0, workspaceName:'',
    }
  })
}

export function projectSubscriptions(contracts:Contract[], accounts:Account[], plans:Plan[]) {
  const owners = new Map(accounts.map(a => [a.id,a]))
  const usage = new Map(plans.map(p => [p.id,new Set<string>()]))
  const today = day()
  for (const a of accounts) a.plans = []
  const rows = contracts.map(item => {
    const account = owners.get(item.accountId)
    const plan = plans.find(p => p.id === item.planId)
    if (!plan) throw new Error('연결된 요금제가 없습니다.')
    const row = { ...item, plan, email:account?.email || '삭제된 계정', archived:!account || !!account.archivedAt }
    if (account && active(row,today)) {
      account.plans.push(planName(plan))
      usage.get(plan.id)?.add(account.id)
    }
    return row
  })
  for (const p of plans) p.accountCount = usage.get(p.id)?.size || 0
  return rows
}
