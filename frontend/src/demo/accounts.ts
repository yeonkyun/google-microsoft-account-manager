import type { Account, Search } from '../features/accounts/model'

export function createAccounts(count: number): Account[] {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1
    const code = String(n).padStart(3, '0')
    const profile = String(Math.ceil(n / 10)).padStart(2, '0')
    return {
      id: String(n), platformId: 'google', email: `orbit.${code}@example.invalid`, name: `계정 ${code}`,
      accountStatus: n === 4 ? 'suspended' : [3, 18, 94].includes(n) ? 'verification' : 'active',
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
    (!subscription || (subscription === 'yes') === !!row.plans.length))
  const field = sort === 'accountStatus' || sort === 'id' ? sort : 'email'
  filtered.sort((a, b) => {
    const order = a[field].localeCompare(b[field], 'ko', { numeric: true }) || a.id.localeCompare(b.id)
    return direction === 'desc' ? -order : order
  })
  return {
    items: structuredClone(filtered.slice((page - 1) * size, page * size)),
    totalElements: filtered.length, totalAccounts: all.length, matchingIds: filtered.map(row => row.id),
    unassigned: all.filter(row => !row.positions.length).length,
    profiles: Array.from(profiles, ([id, name]) => ({ id, name })),
  }
}
