import { ApiError, type Transport } from '../shared/http/request'

export function createDemo(): Transport {
  let signedIn = true
  return async path => {
    if (path === '/session/login') return { state: 'verify' }
    if (path === '/session/verify') signedIn = true
    if (path === '/session/logout') signedIn = false
    if (path.startsWith('/session')) return { state: signedIn ? 'active' : 'anonymous', name: '운영자' }
    if (!signedIn) throw new ApiError('AUTH_REQUIRED', '다시 로그인해 주세요.', 401)
    throw new ApiError('NOT_FOUND', '요청을 찾을 수 없습니다.', 404)
  }
}
