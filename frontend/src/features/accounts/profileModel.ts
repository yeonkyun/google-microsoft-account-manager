import type { Account } from './model'

export type Profile = {
  id: string
  platformId: string
  name: string
  kind: 'server' | 'local'
  version: number
  members: Pick<Account, 'id' | 'email' | 'accountStatus' | 'plans'>[]
}
