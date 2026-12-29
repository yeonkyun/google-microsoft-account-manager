import type { Plan, SeatTier } from './model'

export type Staff = {
  id:string; label:string; email:string; role:string; tierId:string; pending:boolean
}
export type StaffInput = Staff & { version:number; remove?:boolean }

export function counts(tier:SeatTier,team:Staff[],policy?:Plan['pendingSeats']) {
  const assigned = team.filter(m => m.tierId === tier.id)
  const pending = assigned.filter(m => m.pending).length
  const used = assigned.length - pending
  const free = tier.count - assigned.length
  const unknown = free < 0 || (pending > 0 && !policy)
  return { used, pending, available:unknown ? null:free,
    provider:unknown ? null:free + (policy === 'accept' ? pending:0) }
}
