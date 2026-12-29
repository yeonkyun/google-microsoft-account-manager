import type { Account } from '../features/accounts/model'
import { ApiError } from '../shared/http/request'
import type { createProfiles } from './profiles'

export function archiveInfo(account: Account) {
  return { id: account.id, email: account.email, version: account.version, archivedAt: account.archivedAt,
    trades: 0, blockers: account.plans.length ? ['이용 중인 구독'] : [] }
}

export function changeArchive(accounts: Account[], profiles: ReturnType<typeof createProfiles>, id: string,
  action: string, version: number, confirmed: boolean) {
  const account = accounts.find(a => a.id === id)
  if (!account || version !== account.version) throw new ApiError('VERSION_CONFLICT', '계정 정보가 바뀌었습니다. 다시 확인하세요.', 409)
  if (action !== 'archive' && !account.archivedAt) throw new ApiError('NOT_ARCHIVED', '보관 중인 계정만 처리할 수 있습니다.', 409)
  if (action === 'erase') {
    if (archiveInfo(account).blockers.length) throw new ApiError('ACTIVE', '남은 업무를 먼저 처리하세요.', 409)
    if (!confirmed) throw new ApiError('REAUTH_REQUIRED','본인 확인이 필요합니다.', 403)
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
