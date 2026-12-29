import { ApiError, type Transport } from '../shared/http/request'
import type { Account, Search } from '../features/accounts/model'
import { createAccounts, editAccount, searchAccounts } from './accounts'
import { importAccounts, type ImportRequest } from './import'
import { createProfiles, profilesRequest } from './profiles'
import { archiveInfo, changeArchive } from './archive'

export function createDemo(): Transport {
  let signedIn = true
  const accounts = createAccounts(128)
  const profiles = createProfiles(accounts)
  const archived = createAccounts(2)
  archived.forEach((a,i) => {
    a.id = `archive-${i}`
    a.email = `old.0${i+1}@example.invalid`
    a.positions = []
    a.archivedAt = '2026-07-17T10:00:00+09:00'
  })
  accounts.push(...archived)
  let confirmation = ''
  const platforms = [{ id: 'google', name: 'Google' }, { id: 'microsoft', name: 'Microsoft' }]
  return async (path, body, method) => {
    if (path === '/session/login') return { state: 'verify' }
    if (path === '/session/verify') signedIn = true
    if (path === '/session/logout') { signedIn = false; confirmation = '' }
    if (path === '/session/confirm' && signedIn) {
      const { action, target } = body as { action:string; target:string }
      confirmation = `${action}/${target}`
      return { confirmed:true }
    }
    if (path.startsWith('/session')) return { state: signedIn ? 'active' : 'anonymous', name: '운영자' }
    if (!signedIn) throw new ApiError('AUTH_REQUIRED', '다시 로그인해 주세요.', 401)
    const url = new URL(path, 'https://orbit.invalid')
    if (url.pathname === '/archive') return accounts
      .filter(a => a.platformId === url.searchParams.get('platformId') && a.archivedAt).map(archiveInfo)
    const action = /^\/accounts\/([^/]+)\/(archive|restore|erase)$/.exec(path)
    if (action && body) {
      const confirmed = confirmation === `${action[2]}/${action[1]}`
      confirmation = ''
      return changeArchive(accounts, profiles, action[1], action[2], (body as Account).version, confirmed)
    }
    if (url.pathname.split('/')[1] === 'profiles') return profilesRequest(profiles, accounts, url, body)
    if (path === '/accounts/search') return searchAccounts(accounts, body as Search)
    if (path === '/accounts/import' || path === '/accounts/import/preview') {
      return importAccounts(accounts, body as ImportRequest, path.endsWith('/preview'))
    }
    if (path === '/accounts' || /^\/accounts\/[^/]+$/.test(path)) {
      const id = path.split('/')[2]
      if (body) return editAccount(accounts, id, body as Partial<Account>)
      const found = accounts.find(row => row.id === id)
      if (!found) throw new ApiError('ACCOUNT_NOT_FOUND', '계정을 찾을 수 없습니다.', 404)
      return structuredClone(found)
    }
    if (path === '/platforms' && !body) return structuredClone(platforms)
    if (path === '/platforms' || path.startsWith('/platforms/')) {
      const name = (body as { name: string }).name.trim()
      const current = method === 'PATCH' ? platforms.find(item => item.id === path.split('/')[2]) : undefined
      if (platforms.some(item => item !== current && item.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError('PLATFORM_DUPLICATE', '이미 등록한 플랫폼입니다.', 409)
      }
      const saved = current || { id: crypto.randomUUID(), name }
      if (!current) platforms.push(saved)
      saved.name = name
      return { ...saved }
    }
    throw new ApiError('NOT_FOUND', '요청을 찾을 수 없습니다.', 404)
  }
}
