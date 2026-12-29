import { ApiError, type Transport } from '../shared/http/request'
import type { Search } from '../features/accounts/model'
import { createAccounts, searchAccounts } from './accounts'

export function createDemo(): Transport {
  let signedIn = true
  const accounts = createAccounts(128)
  const platforms = [{ id: 'google', name: 'Google' }, { id: 'microsoft', name: 'Microsoft' }]
  return async (path, body, method) => {
    if (path === '/session/login') return { state: 'verify' }
    if (path === '/session/verify') signedIn = true
    if (path === '/session/logout') signedIn = false
    if (path.startsWith('/session')) return { state: signedIn ? 'active' : 'anonymous', name: '운영자' }
    if (!signedIn) throw new ApiError('AUTH_REQUIRED', '다시 로그인해 주세요.', 401)
    if (path === '/accounts/search') return searchAccounts(accounts, body as Search)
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
