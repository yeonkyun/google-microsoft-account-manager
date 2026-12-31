import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test } from 'vitest'
import { PlatformScope } from '../../app/Platform'
import { Session } from '../../app/Session'
import { createDemo } from '../../demo/server'
import { day, shiftDay } from '../../shared/dates'
import type { Transport } from '../../shared/http/request'
import type { Subscription } from './model'
import { Subscriptions } from './Subscriptions'

HTMLDialogElement.prototype.showModal ??= function() { this.open = true }
HTMLDialogElement.prototype.close ??= function() { this.open = false }
afterEach(cleanup)

test('공유 필터가 표에 보이는 상태와 일치하며 공유 중인 행만 내보낸다',async () => {
  const api = createDemo()
  const [base] = await api('/subscriptions?platformId=google') as Subscription[]
  const today = day()
  const active = {...base,start:today,endsOn:'',sharing:true}
  const rows = [
    {...active,id:'future',start:shiftDay(today,1)},
    {...active,id:'ended',start:shiftDay(today,-2),endsOn:shiftDay(today,-1)},
    {...active,id:'archived',archived:true},
    {...active,id:'team',sharing:false,plan:{...base.plan,workspace:true}},
    {...active,id:'personal',sharing:false},
    {...active,id:'shared'},
  ]
  let exported:unknown
  const send:Transport = (path,body,...args) => {
    if (path.startsWith('/subscriptions?')) return Promise.resolve(rows)
    if (path === '/exports') exported = body
    return api(path,body,...args)
  }
  render(<MemoryRouter><Session demo send={send}><PlatformScope><Subscriptions /></PlatformScope></Session></MemoryRouter>)
  await screen.findByText('계정 1개의 구독 6건')
  const filter = screen.getByLabelText('공유 여부')
  const states = {'공유 중':'shared',개인:'personal',워크스페이스:'team','시작 전':'future',종료:'ended',보관:'archived'}
  for (const [state,id] of Object.entries(states)) {
    const option = screen.getByRole('option',{name:state}) as HTMLOptionElement
    fireEvent.change(filter,{target:{value:option.value}})
    const links = screen.getAllByRole('link',{name:/ 상세$/})
    expect(links.map(link => link.getAttribute('href'))).toEqual([`/subscriptions/${id}`])
  }
  fireEvent.change(filter,{target:{value:'공유 중'}})
  fireEvent.click(screen.getByRole('button',{name:'내보내기'}))
  fireEvent.click(screen.getByRole('button',{name:'1행 다운로드'}))
  await waitFor(() => expect(exported).toMatchObject({kind:'subscriptions',ids:['shared']}))
})
