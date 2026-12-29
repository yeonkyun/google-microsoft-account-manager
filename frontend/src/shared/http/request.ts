export type Transport = (path: string, body?: unknown, method?: string, key?:string) => Promise<unknown>

export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message)
  }
}

export const send: Transport = async (path, body, method = body === undefined ? 'GET' : 'POST',key) => {
  const headers = new Headers({ Accept: 'application/json, application/problem+json' })
  if (method !== 'GET') {
    const csrf = await send('/csrf') as { token?: string }
    if (!csrf?.token) throw new Error('요청을 확인할 수 없습니다.')
    headers.set('X-CSRF-TOKEN', csrf.token)
    if (key) headers.set('Idempotency-Key',key)
  }
  const file = /\/files\/[^/]+\/(preview|download)$/.test(path)
  if (file) headers.set('Accept','application/pdf, image/jpeg, image/png, application/problem+json')
  if (body !== undefined && !(body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api/v1${path}`, {
    method, headers, credentials: 'same-origin', cache: 'no-store',
    body: body instanceof FormData ? body : JSON.stringify(body),
  })
  if (response.status === 204) return
  if (file && response.ok) return response.blob()
  const data = response.headers.get('content-type')?.includes('json') ? await response.json() : undefined
  if (!response.ok) throw new ApiError(data?.code, data?.detail || '요청을 처리할 수 없습니다.', response.status)
  if (data === undefined) throw new Error('서버 응답을 확인할 수 없습니다.')
  return data
}
