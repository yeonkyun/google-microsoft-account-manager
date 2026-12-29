import { day } from '../../shared/dates'
import type { Account } from '../accounts/model'
import { active, cycleAt, through } from '../subscriptions/calendar'
import type { Subscription } from '../subscriptions/model'

export const invitations = { ready:'발송 전', sent:'수락 대기', joined:'가입 완료', expired:'초대 만료', failed:'가입 확인 필요', released:'반환 확인' }
export const shares = { unknown:'미확인', active:'공유 중', off:'미공유' }
export type MemberEvent = {
  time:string; status:keyof typeof invitations; email:string; previous?:string; reason?:string; confirmation?:string
  sentOn?:string
}
export type MemberChange = {
  id?:string; version:number; label:string; email:string; status:keyof typeof invitations; returned?:boolean
  access?:Record<string,keyof typeof shares>; reason?:string; confirmation?:string; sentOn?:string; sent?:boolean
  confirmedAddress?:string
}
export type Member = {
  buyerId?:string
  id:string; slot:number; label:string; email:string; status:keyof typeof invitations
  events:MemberEvent[]; access:Record<string,keyof typeof shares>
}
export type Family = {
  id:string; version:number; accountId:string; platformId:string; name:string
  capacity:number; extra:number|null; subscriptionIds:string[]; members:Member[]
}
export type Group = Family & {
  email:string; allowNew:boolean; accountStatus:Account['accountStatus']; archived:boolean; deleted?:boolean
  subscriptions:Subscription[]
}

export function usedAddress(member:Member,address:string) {
  return !!address && (member.email.toLowerCase() === address || member.events.some(e =>
    e.email.toLowerCase() === address || e.previous?.toLowerCase() === address))
}

export function unlinkedGroups(groups:Group[],address:string) {
  return groups.filter(g => g.members.some(m => !m.buyerId && usedAddress(m,address))).map(g => g.name)
}

export function occupied(group:Family) {
  return group.members.filter(m => m.status !== 'released')
}

export function matchingGroups(groups:Group[],{search,plan,state}:{search:string;plan:string;state:string}) {
  const query = search.trim().toLowerCase()
  return groups.flatMap(g => {
    if (![g.name,g.email,...g.members.map(m => m.email)].some(v => v.toLowerCase().includes(query))) return []
    const subscriptions = plan ? g.subscriptions.filter(s => s.planId === plan):g.subscriptions
    if (plan && !subscriptions.length) return []
    const vacancy = vacancies({...g,subscriptions})
    if (state && (state === 'open') !== (vacancy.count > 0)) return []
    return [{...g,vacancy}]
  })
}

export function vacancies(group:Group, subscriptionId?:string, date = day()) {
  function excluded(reason:string) { return { count:0, reason } }
  if (group.archived) return excluded('보관 계정')
  if (!group.allowNew) return excluded('신규 배정 중지')
  if (group.accountStatus !== 'active') return excluded('계정 확인 필요')
  if (group.extra === null) return excluded('정원 확인 필요')
  const count = group.capacity - occupied(group).length - group.extra
  if (count < 1) return excluded('정원 마감')
  const matching = group.subscriptions.filter(s => (!subscriptionId || s.id === subscriptionId) &&
    s.sharing && !s.plan.workspace && s.plan.mode !== 'none' && active(s,date))
  if (!matching.length) return excluded('공유 구독 없음')
  if (!matching.some(s => s.verified)) return excluded('제공 조건 확인')
  if (!matching.some(s => s.verified && through(s) >= cycleAt(s,date).end(1))) return excluded('제공 기한 확인')
  return { count, reason:'후보' }
}
