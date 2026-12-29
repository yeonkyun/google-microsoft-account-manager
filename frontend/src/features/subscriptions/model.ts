export const modes = {
  none:'공유 없음', group:'그룹 전체', member:'구성원별',
}
export type Plan = {
  id:string; platformId:string; version:number
  name:string; currency:string; cost:string; monthlyWon:number; cycle:number
  mode:keyof typeof modes
  workspace:boolean; perSeat:boolean; pendingSeats?: 'send' | 'accept'
  accountCount:number
  reminderIds:string[]
}

export function planName(plan:Plan) {
  return `${plan.name} (${plan.currency})`
}
