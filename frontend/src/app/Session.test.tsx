import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { Session, useSession } from './Session'
import { ApiError } from '../shared/http/request'

afterEach(cleanup)

function Protected() {
  const { request } = useSession()
  return <button type="button" onClick={() => request('/private').catch(() => {})}>업무 조회</button>
}

test('추가 인증 전에는 업무를 표시하지 않고 만료 시 다시 로그인한다', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce({ state: 'verify' })
    .mockResolvedValueOnce({ state: 'active', name: '운영자' })
    .mockRejectedValueOnce(new ApiError('AUTH_REQUIRED', '다시 로그인하세요.', 401))
  render(<MemoryRouter><Session send={send} demo><Protected /></Session></MemoryRouter>)
  const verify = await screen.findByRole('button', { name: '체험 인증 완료' })
  expect(screen.queryByText('업무 조회')).toBeNull()
  fireEvent.click(verify)
  fireEvent.click(await screen.findByText('업무 조회'))
  expect(await screen.findByText('운영자 로그인')).toBeTruthy()
  expect(screen.queryByText('업무 조회')).toBeNull()
  expect(send.mock.calls.map(call => call[0])).toEqual(['/session', '/session/verify', '/private'])
})

test('연결 실패를 인증 성공으로 표시하지 않고 재시도한다', async () => {
  const send = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue({ state: 'active', name: '운영자' })
  render(<MemoryRouter><Session send={send}><Protected /></Session></MemoryRouter>)
  const retry = await screen.findByRole('button', { name: '다시 시도' })
  expect(screen.queryByText('업무 조회')).toBeNull()
  fireEvent.click(retry)
  expect(await screen.findByText('업무 조회')).toBeTruthy()
})
