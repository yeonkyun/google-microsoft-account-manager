import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { MemoryRouter } from 'react-router'
import { createDemo } from '../demo/server'
import type { Subscription } from '../features/subscriptions/model'
import { day,shiftDay } from '../shared/dates'
import type { Transport } from '../shared/http/request'
import { Demo } from '../stories/Demo'
import { App } from './App'
import { Session } from './Session'

afterEach(cleanup)

test('월말까지 예정이 없어도 결제일이 지난 구독은 정산 화면과 같은 건수로 표시한다',async () => {
  const api = createDemo()
  const [sub] = await api('/subscriptions?platformId=google') as Subscription[]
  const send:Transport = (path,...args) => path.startsWith('/subscriptions?')
    ? Promise.resolve([{...sub,deal:'regular',nextBill:shiftDay(day(),-1)}]):api(path,...args)
  render(<MemoryRouter><Session send={send} demo><App /></Session></MemoryRouter>)
  const card = await screen.findByRole('link',{name:/월말까지 결제 예정/})
  expect(card.textContent).toContain('기한 지난 결제 1건')
  expect(card.textContent).not.toContain('이번 달 남은 결제가 없습니다.')
  fireEvent.click(card)
  expect(await screen.findByRole('heading',{name:'기한 지난 결제 1건'})).toBeTruthy()
})

test('이용 안내에 체험 데이터의 한계를 밝히고 선택한 플랫폼의 업무로 이동한다',async () => {
  render(<Demo path="/guide?platform=microsoft" />)
  await screen.findByRole('heading',{name:'이용 안내'})
  expect(screen.getByText(/새로고침하면 변경 내용이 사라집니다/)).toBeTruthy()
  const entry = screen.getByRole('link',{name:'시트 가져오기'})
  expect(entry.getAttribute('href')).toBe('/accounts/import?platform=microsoft')
  fireEvent.click(entry)
  expect(await screen.findByLabelText('표 붙여넣기')).toBeTruthy()
})

test('다른 플랫폼의 링크에는 해당 플랫폼만 유지하고 현재 화면의 조건은 전달하지 않는다', async () => {
  render(<Demo path="/menu?platform=microsoft&status=active" />)
  await screen.findByRole('heading',{name:'전체 메뉴'})
  for (const link of screen.getAllByRole('link',{name:'계정 관리'})) {
    expect(link.getAttribute('href')).toBe('/accounts?platform=microsoft')
  }
})

test('없는 플랫폼 주소에서는 다른 계정을 노출하지 않고 기본 화면으로 복귀한다', async () => {
  render(<Demo path="/menu?platform=missing" />)
  fireEvent.click(await screen.findByRole('link',{name:'기본 플랫폼으로 이동'}))
  expect(await screen.findByRole('heading',{name:'대시보드'})).toBeTruthy()
})

test('잘못된 주소에서 전체 메뉴로 돌아간다', async () => {
  render(<Demo path="/missing" />)
  expect(await screen.findByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: '전체 메뉴로 이동' }))
  expect(screen.getByRole('heading', { name: '전체 메뉴' })).toBeTruthy()
})
