import type { Staff } from './seats'

export const modes = {
  none:'공유 없음', group:'그룹 전체', member:'구성원별',
}
export type Plan = {
  id:string; platformId:string; version:number
  name:string; currency:string; cost:string; monthlyWon:number; cycle:number
  mode:keyof typeof modes
  workspace:boolean; perSeat:boolean; pendingSeats?: 'send' | 'accept'
  accountCount:number; hasSubscriptions:boolean
  reminderIds:string[]
}

export function planName(plan:Plan) {
  return `${plan.name} (${plan.currency})`
}

export type SeatTier = { id:string; name:string; count:number; cost:string }
export type Contract = {
  id:string; version:number; platformId:string; accountId:string; planId:string
  start:string; paidThrough:string; nextBill:string; billingAnchor?:string; maintainUntil:string; endsOn:string
  deal:'regular' | 'trial' | 'student'; benefitEnd:string; custom:Record<string,string>
  cycle:number; cost:string; sharing:boolean; verified:boolean
  workspaceName:string; tiers:SeatTier[]
  team?:Staff[]
}
export type SubscriptionInput = Contract & { planVersion:number }
export type Subscription = Contract & {
  email:string; plan:Plan; archived:boolean; deleted?:boolean
}
