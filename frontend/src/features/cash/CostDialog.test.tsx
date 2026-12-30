import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router'
import {afterEach,expect,test} from 'vitest'
import {PlatformScope} from '../../app/Platform'
import {Session} from '../../app/Session'
import {createDemo} from '../../demo/server'
import type {Transport} from '../../shared/http/request'
import type {Subscription} from '../subscriptions/model'
import {Costs} from './CostDialog'

// jsdom에는 dialog를 열고 닫는 메서드가 없다.
HTMLDialogElement.prototype.showModal ??= function() { this.open = true }
HTMLDialogElement.prototype.close ??= function() { this.open = false }

afterEach(cleanup)

test('구독비 입력 중 재조회해도 창을 연 시점의 결제 주기와 버전으로 저장한다',async () => {
  const api = createDemo()
  const read = async () => (await api('/subscriptions?platformId=google') as Subscription[])[8]
  const initial = await read()
  await api('/subscriptions/9',{...initial,planVersion:initial.plan.version,start:'2025-05-01',paidThrough:'2025-05-31',nextBill:'2025-06-01'},'PATCH')
  const row = await read()
  let submitted:unknown
  const send:Transport = (path,body,...args) => {
    if (path === '/charges') submitted = body
    return api(path,body,...args)
  }
  const view = (sub:Subscription) => <MemoryRouter>
    <Session demo send={send}><PlatformScope><Costs row={sub} /></PlatformScope></Session>
  </MemoryRouter>
  const page = render(view(row))
  await screen.findByText('기록한 결제가 없습니다.')
  fireEvent.click(screen.getByRole('button',{name:'구독비 기록'}))
  fireEvent.change(screen.getByLabelText(/실제 청구액/),{target:{value:'9350'}})
  await api('/subscriptions/9',{...row,planVersion:row.plan.version,cycle:12,cost:'12000'},'PATCH')
  page.rerender(view(await read()))
  fireEvent.click(screen.getByRole('button',{name:'지출 확정'}))
  expect(submitted).toMatchObject({version:1,due:'2025-06-01',cost:'1000',won:9350})
  expect((await screen.findByRole('alert')).textContent).toContain('구독이 변경')
  expect(screen.getByText(/다음 결제일을 2025-07-01/)).toBeTruthy()
  expect(screen.getByDisplayValue('9350')).toBeTruthy()
})
