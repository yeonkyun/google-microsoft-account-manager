import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { Session, useSession } from './Session'
import { ApiError } from '../shared/http/request'
import { useSave } from './useSave'

afterEach(cleanup)

function Pay() {
  const {saveOnce,busy,error} = useSave()
  return <>
    <button type="button" disabled={busy} onClick={() => saveOnce('/payments',{amount:1000})}>입금 기록</button>
    {error && <p role="alert">{error.message}</p>}
  </>
}

test('저장 응답 유실 후 재시도는 같은 키로, 성공 후 새 작업은 새 키로 요청한다',async () => {
  const send = vi.fn().mockResolvedValueOnce({state:'active',name:'운영자'})
    .mockRejectedValueOnce(new Error('응답 유실')).mockResolvedValue({saved:true})
  render(<MemoryRouter><Session send={send} demo><Pay /></Session></MemoryRouter>)
  const record = await screen.findByText('입금 기록')
  fireEvent.click(record)
  await screen.findByRole('alert')
  fireEvent.click(record)
  await screen.findByRole('button',{name:'입금 기록'})
  fireEvent.click(record)
  await screen.findByRole('button',{name:'입금 기록'})
  const [first,retry,next] = send.mock.calls.slice(1).map(call => call[3])
  expect(first).toBeTruthy()
  expect(retry).toEqual(first)
  expect(next).toBeTruthy()
  expect(next).not.toEqual(first)
})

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
