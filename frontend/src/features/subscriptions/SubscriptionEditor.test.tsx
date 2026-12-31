import { useQueryClient } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test } from 'vitest'
import { PlatformScope } from '../../app/Platform'
import { Session } from '../../app/Session'
import { useCollection } from '../../app/useCollection'
import { createDemo } from '../../demo/server'
import type { Plan, Subscription } from './model'
import { SubscriptionEditor } from './SubscriptionEditor'
import { SubscriptionDetail } from './Subscriptions'

afterEach(cleanup)

test('구독 추가에서 다음 결제가 9999년을 넘으면 자동으로 채운 날짜와 알림을 비운다', async () => {
  render(<MemoryRouter initialEntries={['/subscriptions/new?account=25']}>
    <Session demo send={createDemo()}><PlatformScope><SubscriptionEditor /></PlatformScope></Session>
  </MemoryRouter>)
  const start = await screen.findByLabelText(/^구독 시작일/)
  const paid = screen.getByLabelText(/^확보한 마지막 이용일/) as HTMLInputElement
  const next = screen.getByLabelText('다음 결제일') as HTMLInputElement
  fireEvent.change(start,{target:{value:'9999-12-31'}})
  expect([paid.value,next.value]).toEqual(['',''])
  expect(screen.queryByText(/^다음 결제 \(/)).toBeNull()
  fireEvent.change(start,{target:{value:'9999-11-30'}})
  expect([paid.value,next.value]).toEqual(['9999-12-29','9999-12-30'])
  fireEvent.change(screen.getByLabelText('결제 주기'),{target:{value:'12'}})
  expect([paid.value,next.value]).toEqual(['',''])
  expect(screen.queryByText(/^다음 결제 \(/)).toBeNull()
})

test('공유 없는 구독은 입력 중과 저장 후 모두 구매자 제공 기한을 표시하지 않는다', async () => {
  const send = createDemo()
  const plan = await send('/plans',{name:'개인용',platformId:'google',currency:'KRW',cost:'1000',
    monthlyWon:0,cycle:1,mode:'none',workspace:false,reminderIds:[]}) as Plan
  render(<MemoryRouter initialEntries={['/subscriptions/new?account=25']}>
    <Session demo send={send}><PlatformScope><Routes>
      <Route path="/subscriptions/new" element={<SubscriptionEditor />} />
      <Route path="/subscriptions/:id" element={<SubscriptionDetail />} />
    </Routes></PlatformScope></Session>
  </MemoryRouter>)
  const select = await screen.findByLabelText(/^요금제/)
  fireEvent.change(select,{target:{value:plan.id}})
  expect(screen.queryByRole('heading',{name:'제공 가능 기한'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'구독 저장'}))
  await screen.findByRole('link',{name:'구독 수정'})
  expect(screen.queryByRole('heading',{name:'제공 가능 기한'})).toBeNull()
})

function Refresh() {
  const query = useQueryClient()
  const { data } = useCollection<Plan>('/plans')
  return <button type="button" onClick={() => void query.invalidateQueries()}>새로고침 {data?.at(-1)?.currency}</button>
}

test('요금제 재조회는 입력 중인 구독료의 통화와 선택 시점의 버전을 바꾸지 않는다', async () => {
  const send = createDemo()
  const plan = await send('/plans',{ name:'선택',platformId:'google',currency:'KRW',cost:'29000',
    monthlyWon:4800,cycle:1,mode:'group',workspace:false,reminderIds:[] }) as Plan
  render(<MemoryRouter initialEntries={['/subscriptions/new?account=25']}>
    <Session demo send={send}><PlatformScope><Refresh /><SubscriptionEditor /></PlatformScope></Session>
  </MemoryRouter>)
  const select = await screen.findByLabelText(/^요금제/)
  fireEvent.change(select,{target:{value:plan.id}})
  expect(screen.getByDisplayValue('29000')).toBeTruthy()
  await send(`/plans/${plan.id}`,{...plan,currency:'JPY',cost:'2900'},'PATCH')
  fireEvent.click(screen.getByRole('button',{name:'새로고침 KRW'}))
  await screen.findByRole('button',{name:'새로고침 JPY'})
  expect(screen.getByLabelText(/실제 구독료 \(KRW\)/)).toBe(screen.getByDisplayValue('29000'))
  expect(screen.getByRole('option',{name:'선택 (KRW)'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'구독 저장'}))
  expect((await screen.findByRole('alert')).textContent).toContain('요금제')
  const rows = await send('/subscriptions?platformId=google') as Subscription[]
  expect(rows.some(s => s.planId === plan.id)).toBe(false)
})

test('같은 Google 계정의 저장용량 구독이 겹치면 안내를 보여 주고 선택한 요금제를 유지한다', async () => {
  render(<MemoryRouter initialEntries={['/subscriptions/new?account=1']}>
    <Session demo send={createDemo()}><PlatformScope><SubscriptionEditor /></PlatformScope></Session>
  </MemoryRouter>)
  const select = await screen.findByLabelText(/^요금제/) as HTMLSelectElement
  fireEvent.change(select,{target:{value:'3'}})
  fireEvent.click(screen.getByRole('button',{name:'구독 저장'}))
  expect((await screen.findByRole('alert')).textContent).toContain('실제 종료일')
  expect(select.value).toBe('3')
})
