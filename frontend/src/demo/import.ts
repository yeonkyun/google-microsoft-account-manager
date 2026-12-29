import type { ImportRow, Preview } from '../features/accounts/import'
import type { Account } from '../features/accounts/model'
import { editAccount } from './accounts'

export type ImportRequest = { platformId: string; rows: ImportRow[] }

export function importAccounts(accounts: Account[], { platformId, rows }: ImportRequest, preview: boolean): Preview[] {
  const existing = new Set(accounts.filter(a => a.platformId === platformId).map(a => a.email.toLowerCase()))
  const counts = new Map<string, number>()
  const valid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  for (const row of rows) {
    const key = row.email.toLowerCase()
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return rows.map(row => {
    const key = row.email.toLowerCase()
    let status = '신규 등록'
    if (!valid(row.email)) status = '계정 이메일 오류'
    else if (existing.has(key)) status = '이미 등록됨'
    else if (row.recoveryEmail && !valid(row.recoveryEmail)) status = '복구 이메일 오류'
    else if (counts.get(key) !== 1) status = '중복'
    else if (!preview) {
      const { email, name, country, recoveryEmail, phone, memo } = row
      editAccount(accounts, undefined, { platformId, email, name, country, recoveryEmail, phone, memo })
      status = '등록 완료'
    }
    return { ...row, status }
  })
}
