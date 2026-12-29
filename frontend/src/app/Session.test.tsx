import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { Session, useSession } from './Session'
import { ApiError } from '../shared/http/request'
import { useSave } from './useSave'

afterEach(cleanup)

function Pay() {
  const {saveOnce,busy,error,recovery} = useSave()
  const pending = recovery(() => {})
  return <>
    <button type="button" disabled={busy} onClick={() => saveOnce('/payments',{amount:1000})}>입금 기록</button>
    <button type="button" disabled={busy} onClick={() => saveOnce('/payments',{amount:2000})}>금액 변경</button>
    {pending && <button type="button" disabled={busy} onClick={pending.repeat}>원래 입금 재시도</button>}
    {error && <p role="alert">{error.message}</p>}
  </>
}

test('저장 응답 유실 후 재시도는 같은 키로, 성공 후 새 작업은 새 키로 요청한다',async () => {
  const send = vi.fn().mockResolvedValueOnce({state:'active',name:'운영자'})
    .mockRejectedValueOnce(new Error('응답 유실')).mockResolvedValue({saved:true})
  render(<MemoryRouter><Session send={send} demo><Pay /></Session></MemoryRouter>)
  const record = await screen.findByText('입금 기록')
  fireEvent.click(record)
  await screen.findByText('원래 입금 재시도')
  fireEvent.click(record)
  await waitFor(() => expect(record.hasAttribute('disabled')).toBe(false))
  fireEvent.click(record)
  await waitFor(() => expect(record.hasAttribute('disabled')).toBe(false))
  const [first,retry,next] = send.mock.calls.slice(1).map(call => call[3])
  expect(first).toBeTruthy()
  expect(retry).toEqual(first)
  expect(next).toBeTruthy()
  expect(next).not.toEqual(first)
})

test('응답이 끊긴 뒤 바뀐 금액 전송을 막고 최초 요청 내용과 키로 복구한다',async () => {
  const send = vi.fn().mockResolvedValueOnce({state:'active',name:'운영자'})
    .mockRejectedValueOnce(new ApiError('UNAVAILABLE','저장 응답 없음',503)).mockResolvedValue({saved:true})
  render(<MemoryRouter><Session send={send} demo><Pay /></Session></MemoryRouter>)
  fireEvent.click(await screen.findByText('입금 기록'))
  const repeat = await screen.findByText('원래 입금 재시도')
  fireEvent.click(screen.getByText('금액 변경'))
  expect(send).toHaveBeenCalledTimes(2)
  fireEvent.click(repeat)
  await waitFor(() => expect(screen.queryByText('원래 입금 재시도')).toBeNull())
  expect(send.mock.calls[2]).toEqual(send.mock.calls[1])
})

function Protected() {
  const { request } = useSession()
  return <button type="button" onClick={() => request('/private').catch(() => {})}>업무 조회</button>
}

test('접근이 거부되면 기존 화면을 감추고 재확인 전까지 업무를 재요청하지 않는다',async () => {
  const send = vi.fn().mockResolvedValueOnce({state:'active'})
    .mockRejectedValueOnce(new ApiError('ACCESS_DENIED','접근 거부',403))
    .mockResolvedValueOnce({state:'active'})
  render(<MemoryRouter><Session send={send}><Protected /></Session></MemoryRouter>)
  fireEvent.click(await screen.findByText('업무 조회'))
  await screen.findByText('접근 권한이 없습니다')
  expect(screen.queryByText('업무 조회')).toBeNull()
  expect(send).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText('권한 다시 확인'))
  await screen.findByText('업무 조회')
  expect(send.mock.calls.map(c => c[0])).toEqual(['/session','/private','/session'])
})

test('로그인 상태 조회의 권한 거부와 연결 장애를 구분한다',async () => {
  const send = vi.fn().mockRejectedValueOnce(new ApiError('ACCESS_DENIED','접근 거부',403))
    .mockResolvedValueOnce(undefined)
  render(<MemoryRouter><Session send={send}><Protected /></Session></MemoryRouter>)
  await screen.findByText('접근 권한이 없습니다')
  fireEvent.click(screen.getByText('로그아웃'))
  await screen.findByText('운영자 로그인')
  expect(send.mock.calls[1][0]).toBe('/session/logout')
})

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
