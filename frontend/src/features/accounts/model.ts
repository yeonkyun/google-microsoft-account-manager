import type { Member } from '../groups/model'
import type { Contract } from '../subscriptions/model'

export const fields = [
  ['email', '계정 이메일', 'email'], ['name', '계정 이름', 'text'], ['country', '국가', 'text'],
  ['recoveryEmail', '복구 이메일', 'email'], ['phone', '전화번호', 'tel'], ['memo', '메모', 'textarea'],
] as const

export const statuses = {
  unverified: '미확인', active: '정상', verification: '인증 필요', recovery: '복구 필요', suspended: '정지',
} as const

export function needsAttention(status: keyof typeof statuses) {
  return status === 'verification' || status === 'recovery' || status === 'suspended'
}

export type Account = {
  id: string
  platformId: string
  email: string
  name?: string
  memo?: string
  country?: string
  recoveryEmail?: string
  phone?: string
  accountStatus: keyof typeof statuses
  checkedAt?: string
  checkedIn?: string
  allowNew: boolean
  archivedAt: string | null
  version: number
  positions: { id: string; name: string; slot: number }[]
  plans: { subscriptionId:string; name:string; deal:Contract['deal'] }[]
  used?: number
  capacity?: number
}

export type AccountDetail = Account & {
  family: {
    id:string; name:string; extra:number|null
    members:(Pick<Member,'id'|'slot'|'label'|'status'|'buyerId'> & {number?:string})[]
  } | null
  workspaces: {id:string;name:string;people:number}[]
}

export type Search = {
  platformId: string
  query: string
  page: number
  size: number
  status?: string
  profileId?: string
  subscription?: string
  sort?: string
  direction?: string
}

export type Results = {
  items: Account[]
  totalElements: number
  totalAccounts: number
  unassigned: number
  profiles: { id: string; name: string }[]
  matchingIds?: string[]
}
