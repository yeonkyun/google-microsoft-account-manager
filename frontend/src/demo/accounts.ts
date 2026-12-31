import { type Account, type Search, statuses } from '../features/accounts/model'
import { ApiError } from '../shared/http/request'

export function editAccount(rows: Account[], id: string | undefined, {checkedProfileId,...data}: Partial<Account> & {checkedProfileId?:string}) {
  const current = rows.find(row => row.id === id)
  if (current?.archivedAt) throw new ApiError('ARCHIVED', '보관함에서 복원한 뒤 수정하세요.', 409)
  if (id && !current) throw new ApiError('ACCOUNT_NOT_FOUND', '계정을 찾을 수 없습니다.', 404)
  if (current && data.version !== current.version) {
    throw new ApiError('VERSION_CONFLICT', '다른 화면에서 변경했습니다. 최신 값과 비교하세요.', 409)
  }
  const platformId = current?.platformId || data.platformId
  const email = (data.email ?? current?.email)?.trim()
  if (!platformId || !email) throw new ApiError('INVALID_INPUT', '플랫폼과 이메일을 확인하세요.', 400)
  if (rows.some(row => row !== current && row.platformId === platformId && row.email.toLowerCase() === email.toLowerCase())) {
    throw new ApiError('ACCOUNT_DUPLICATE', '이미 등록한 계정입니다. 보관함도 확인하세요.', 409)
  }
  const saved: Account = {
    allowNew: true, accountStatus: 'unverified', archivedAt: null, positions: [], plans: [],
    ...current, ...data, id: current?.id || crypto.randomUUID(), email, platformId, version: current ? current.version + 1 : 0,
  }
  if (!Object.hasOwn(statuses,saved.accountStatus)) throw new ApiError('INVALID_STATUS','계정 상태를 확인하세요.',400)
  if (data.accountStatus !== undefined) {
    const position = current?.positions.find(p => p.id === checkedProfileId)
    if (checkedProfileId && !position) throw new ApiError('INVALID_PROFILE','계정이 속한 프로필을 다시 선택하세요.',409)
    saved.checkedAt = data.accountStatus === 'unverified' ? undefined : new Date().toISOString()
    saved.checkedIn = saved.checkedAt ? position?.name : undefined
  }
  if (current) Object.assign(current, saved)
  else rows.push(saved)
  return structuredClone(saved)
}

export function createAccounts(count: number): Account[] {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1
    const code = String(n).padStart(3, '0')
    const profile = String(Math.ceil(n / 10)).padStart(2, '0')
    return {
      id: String(n), platformId: 'google', email: `orbit.${code}@example.invalid`, name: `계정 ${code}`,
      accountStatus: n === 4 ? 'suspended' : [3, 18, 94].includes(n) ? 'verification' : 'active',
      memo:n === 3 ? '하늘 문의 확인':'',
      allowNew: n !== 4 && n !== 9, archivedAt: null, version: 0,
      positions: index >= 120 ? [] : [
        { id: profile, name: `서버 ${profile}`, slot: index % 10 + 1 },
        ...(index === 0 ? [{ id: 'local', name: '로컬 01', slot: 1 }] : []),
      ],
      plans: [],
    }
  })
}

export function searchAccounts(accounts: Account[], input: Search) {
  const { platformId, query, page, size, status, profileId, subscription, sort, direction } = input
  const all = accounts.filter(row => row.platformId === platformId && !row.archivedAt)
  const profiles = new Map(all.flatMap(row => row.positions.map(p => [p.id, p.name] as const)))
  const term = query.trim().toLowerCase()
  const filtered = all.filter(row =>
    (!term || [row.name, row.email, row.memo].some(value => value?.toLowerCase().includes(term))) &&
    (!status || row.accountStatus === status) &&
    (!profileId || (profileId === 'none' ? !row.positions.length : row.positions.some(p => p.id === profileId))) &&
    (!subscription || (subscription === 'yes' ? row.plans.length > 0 :
      subscription === 'no' ? !row.plans.length : row.plans.some(plan => plan.deal === subscription))))
  // 체험 계정은 임의 ID를 쓰므로 배열에 추가한 순서가 서버의 등록 번호 순서다.
  if (sort !== 'id') {
    const field = sort === 'accountStatus' ? sort : 'email'
    filtered.sort((a, b) => a[field].localeCompare(b[field], 'ko', { numeric: true }))
  }
  if (direction === 'desc') filtered.reverse()
  return {
    items: structuredClone(filtered.slice((page - 1) * size, page * size)),
    totalElements: filtered.length, totalAccounts: all.length, matchingIds: filtered.map(row => row.id),
    unassigned: all.filter(row => !row.positions.length).length,
    profiles: Array.from(profiles, ([id, name]) => ({ id, name })),
  }
}
