import type { Account } from '../features/accounts/model'
import type { BuyerRecord } from '../features/buyers/model'
import { day } from '../shared/dates'
import { type Family, type Group, type Member, occupied } from '../features/groups/model'
import type { Contract, Subscription } from '../features/subscriptions/model'
import { ApiError } from '../shared/http/request'

export function createGroups(contracts:Contract[]):Family[] {
  const labels = ['하늘','단비','파랑','별빛','미래','겨울','샛별','하늘']
  let number = 0
  return Array.from({ length:10 },(_,i) => {
    const id = String(i+1)
    const members:Member[] = Array.from({ length:i === 5 ? 5 : i%3+1 },(_,j) => {
      const n = number++
      return { id:String(n+1), slot:j+1, label:labels[n%labels.length], email:`member.${n+1}@example.invalid`,
        status:n === 4 ? 'failed' : n === 8 ? 'expired' : n%5 === 2 ? 'sent':'joined', events:[],access:{} }
    })
    return { id, version:0, platformId:'google', name:`그룹 ${id.padStart(2,'0')}`, accountId:id,
      capacity:5, extra:i === 6 ? null : i === 4 ? 1 : 0, members,
      subscriptionIds:contracts.filter(s => s.accountId === id && s.sharing).map(s => s.id) }
  })
}

export function projectGroups(groups:Family[],accounts:Account[],subscriptions:Subscription[]):Group[] {
  const owners = new Map(accounts.map(a => [a.id,a]))
  const byId = new Map(subscriptions.map(s => [s.id,s]))
  return groups.map(group => {
    const account = owners.get(group.accountId)
    if (account) {
      account.used = occupied(group).length
      account.capacity = group.capacity
    }
    return { ...group, email:account?.email || '삭제된 계정', archived:!account || !!account.archivedAt, deleted:!account,
      allowNew:!!account?.allowNew, accountStatus:account?.accountStatus || 'unverified',
      subscriptions:group.subscriptionIds.flatMap(id => byId.get(id) || []) }
  })
}

export function saveGroup(groups:Family[],accounts:Account[],subscriptions:Subscription[],buyers:BuyerRecord[],id:string|undefined,input:Family) {
  const current = groups.find(g => g.id === id)
  if (id && current?.version !== input.version) throw new ApiError('VERSION_CONFLICT','그룹 정보가 변경됐습니다.',409)
  const { accountId, platformId, capacity, extra, subscriptionIds } = input
  const owner = accounts.find(a => a.id === accountId && a.platformId === platformId)
  const name = input.name.trim()
  const used = current ? occupied(current) : []
  if (!name || !owner || (!current && owner.archivedAt) || (current && current.accountId !== accountId) ||
    groups.some(g => g !== current && g.accountId === accountId) || !Number.isSafeInteger(capacity) || capacity < 1 ||
    used.some(m => m.slot > capacity) || (extra !== null && (!Number.isSafeInteger(extra) || extra < 0 || extra+used.length > capacity)) ||
    subscriptionIds.some(key => !subscriptions.some(s => s.id === key && s.accountId === accountId && !s.plan.workspace && s.plan.mode !== 'none'))) {
    throw new ApiError('INVALID_GROUP','계정의 기존 그룹, 자리 수와 연결할 구독을 확인하세요.',400)
  }
  const removed = current?.subscriptionIds.filter(key => !subscriptionIds.includes(key))
  if (removed?.length && buyers.some(b => b.terms.some(t => removed.includes(t.subscriptionId) && !t.canceled && t.end >= day()))) {
    throw new ApiError('LIVE_TERM','남은 이용 기간이 있는 구독입니다. 구매자 이용 내역을 확인한 뒤 연결을 해제하세요.',409)
  }
  const item:Family = { id:id || crypto.randomUUID(), version:current ? current.version+1 : 0,
    accountId,platformId,name,capacity,extra,subscriptionIds:[...new Set(subscriptionIds)],members:current?.members || [] }
  if (current) Object.assign(current,item)
  else groups.push(item)
  return structuredClone(item)
}
