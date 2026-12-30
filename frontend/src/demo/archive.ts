import type { Account } from '../features/accounts/model'
import type { Charge } from '../features/cash/costs'
import type { BuyerRecord } from '../features/buyers/model'
import { pendingRefund } from '../features/buyers/refunds'
import { type Family, occupied } from '../features/groups/model'
import { planName, type Subscription } from '../features/subscriptions/model'
import { day } from '../shared/dates'
import { ApiError } from '../shared/http/request'
import type { createProfiles } from './profiles'

type Records = { subscriptions:Subscription[]; families:Family[]; buyers:BuyerRecord[]; charges:Charge[] }

export function archiveInfo(account: Account,{subscriptions,families,buyers,charges}:Records) {
  const today = day()
  const subs = subscriptions.filter(s => s.accountId === account.id)
  const ids = new Set(subs.map(s => s.id))
  const family = families.find(g => g.accountId === account.id)
  const terms = buyers.flatMap(b => b.terms.filter(t => ids.has(t.subscriptionId)))
  const orders = new Set(terms.map(t => t.orderId))
  const costs = charges.filter(c => ids.has(c.subscriptionId))
  const blockers = []
  if (costs.some(c => c.won === null)) blockers.push('청구 미확정')
  if (subs.some(s => !s.endsOn || s.endsOn >= today)) blockers.push('이용 중인 구독')
  if (terms.some(t => !t.canceled && t.end >= today)) blockers.push('남은 이용 기간')
  if (family && (occupied(family).length || family.extra !== 0)) blockers.push('반환할 자리')
  if (subs.some(s => s.team?.length)) blockers.push('팀 구성원')
  if (buyers.some(b => b.payments.some(p => p.orderId && orders.has(p.orderId) && pendingRefund(p)))) {
    blockers.push('처리 중인 환불')
  }
  return { id: account.id, email: account.email, version: account.version, archivedAt: account.archivedAt,
    trades: orders.size + costs.length, blockers, groupId:family?.id, subscriptions:subs.map(s => ({id:s.id,name:planName(s.plan)})) }
}

export function changeArchive(accounts: Account[], profiles: ReturnType<typeof createProfiles>, id: string,
  action: string, version: number, confirmed: boolean, records:Records) {
  const account = accounts.find(a => a.id === id)
  if (!account || version !== account.version) throw new ApiError('VERSION_CONFLICT', '계정 정보가 바뀌었습니다. 다시 확인하세요.', 409)
  if (action !== 'archive' && !account.archivedAt) throw new ApiError('NOT_ARCHIVED', '보관 중인 계정만 처리할 수 있습니다.', 409)
  if (action === 'erase') {
    if (archiveInfo(account,records).blockers.length) throw new ApiError('ACTIVE', '남은 업무를 먼저 처리하세요.', 409)
    if (!confirmed) throw new ApiError('RECONFIRM_REQUIRED','본인 확인이 필요합니다.', 403)
    accounts.splice(accounts.indexOf(account), 1)
  } else {
    account.archivedAt = action === 'archive' ? new Date().toISOString() : null
    account.version++
  }
  for (const position of account.positions) {
    const profile = profiles.get(position.id)
    if (profile) profile.version++
    accounts.filter(a => !a.archivedAt).flatMap(a => a.positions.filter(p => p.id === position.id))
      .sort((a,b) => a.slot-b.slot).forEach((p,i) => { p.slot = i+1 })
  }
  return { id }
}
