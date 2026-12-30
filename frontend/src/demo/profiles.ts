import type { Account } from '../features/accounts/model'
import type { Profile } from '../features/accounts/profileModel'
import { ApiError } from '../shared/http/request'

type Record = Omit<Profile, 'members'>

function qualified(p: Record) {
  return `${p.kind === 'server' ? '서버':'로컬'} · ${p.name}`
}

export function createProfiles(accounts: Account[]) {
  const profiles = new Map<string, Record>()
  for (const a of accounts) for (const {id,name} of a.positions) {
    profiles.set(id, { id, name, kind: id === 'local' ? 'local' : 'server', platformId: a.platformId, version: 0 })
  }
  return profiles
}

export function profilesRequest(profiles: ReturnType<typeof createProfiles>, accounts: Account[], url: URL, body: unknown) {
  if (!body) {
    const result: Profile[] = []
    for (const p of profiles.values()) {
      if (p.platformId !== url.searchParams.get('platformId')) continue
      const members = accounts.flatMap(a => a.positions.filter(pos => pos.id === p.id && !a.archivedAt)
        .map(({slot}) => ({ id:a.id, email:a.email, accountStatus:a.accountStatus, plans:a.plans, slot })))
      result.push({ ...p, members: members.sort((a,b) => a.slot - b.slot) })
    }
    return structuredClone(result)
  }
  if (url.pathname === '/profiles') {
    const { name, kind, platformId } = body as Record
    const matching = Array.from(profiles.values()).filter(p => p.platformId === platformId && p.name === name.trim())
    if (!name.trim() || matching.some(p => p.kind === kind)) {
      throw new ApiError('INVALID_PROFILE','같은 구분에서 사용하지 않은 이름을 입력하세요.',409)
    }
    const saved = { id:crypto.randomUUID(), name:name.trim(), kind, platformId, version:0 }
    const prior = matching[0]
    if (prior) for (const account of accounts) {
      if (account.platformId !== prior.platformId) continue
      const position = account.positions.find(pos => pos.id === prior.id)
      if (position) position.name = qualified(prior)
      if (account.checkedIn === prior.name) account.checkedIn = qualified(prior)
    }
    profiles.set(saved.id, saved)
    return { ...saved, members:[] }
  }
  const p = profiles.get(url.pathname.split('/')[2])
  const { version, ids } = body as { version:number; ids:string[] }
  if (!p || version !== p.version) throw new ApiError('VERSION_CONFLICT','배치가 바뀌었습니다. 최신 순서를 확인하세요.',409)
  const slots = new Map(ids.map((id,i) => [id, i+1]))
  if (slots.size !== ids.length) throw new ApiError('DUPLICATE','같은 계정이 두 번 포함됐습니다.',409)
  const active = accounts.filter(a => a.platformId === p.platformId && !a.archivedAt)
  if (active.filter(a => slots.has(a.id)).length !== ids.length) {
    throw new ApiError('ACCOUNT_MISSING','보관되었거나 사용할 수 없는 계정입니다.',409)
  }
  const name = Array.from(profiles.values()).some(other =>
    other.platformId === p.platformId && other.id !== p.id && other.name === p.name) ? qualified(p) : p.name
  for (const a of active) {
    const slot = slots.get(a.id)
    a.positions = a.positions.filter(pos => pos.id !== p.id)
    if (slot) a.positions.push({ id:p.id, name, slot })
  }
  p.version++
  return { id:p.id }
}
