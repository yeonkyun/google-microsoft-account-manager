import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { afterEach, expect, test } from 'vitest'
import { PlatformScope } from '../../app/Platform'
import { Session } from '../../app/Session'
import { createDemo } from '../../demo/server'
import type { Transport } from '../../shared/http/request'
import { Profiles } from './Profiles'

HTMLDialogElement.prototype.showModal ??= function() { this.open = true }
HTMLDialogElement.prototype.close ??= function() { this.open = false }
afterEach(cleanup)

function ReturnToProfiles() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>뒤로</button>
}

test('로컬 탭의 첫 계정을 보고 뒤로 가면 같은 탭과 계정 목록을 복원한다',async () => {
  render(<MemoryRouter initialEntries={['/profiles']}><Session demo send={createDemo()}><PlatformScope>
    <Routes>
      <Route path="/profiles" element={<Profiles />} />
      <Route path="/accounts/:id" element={<ReturnToProfiles />} />
    </Routes>
  </PlatformScope></Session></MemoryRouter>)
  fireEvent.click(await screen.findByRole('tab',{name:/로컬 1/}))
  const table = await screen.findByRole('table')
  const link = within(table).getByRole('link')
  const name = link.getAttribute('aria-label')
  fireEvent.click(link)
  fireEvent.click(await screen.findByRole('button',{name:'뒤로'}))
  expect((await screen.findByRole('tab',{name:/로컬 1/})).getAttribute('aria-selected')).toBe('true')
  expect(within(screen.getByRole('table')).getByRole('link').getAttribute('aria-label')).toBe(name)
})

async function list(send:Transport) {
  render(<MemoryRouter><Session demo send={send}><PlatformScope><Profiles /></PlatformScope></Session></MemoryRouter>)
  return screen.findByRole('button',{name:/orbit.001@example.invalid 순서 이동/})
}
const first = () => within(screen.getByRole('table')).getAllByRole('link')[0].getAttribute('href')

test('첫 계정의 위 이동과 저장 중 연타는 건너뛰고 바뀐 순서만 한 번 보낸다', async () => {
  const api = createDemo()
  const changes:unknown[] = []
  let release!:() => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const button = await list(async (path,body,method,key) => {
    if (method === 'PUT') {
      changes.push([path,body])
      await pending
    }
    return api(path,body,method,key)
  })
  expect(screen.queryByText('순서 편집')).toBeNull()
  fireEvent.keyDown(button,{key:'ArrowUp'})
  expect(changes).toHaveLength(0)
  fireEvent.keyDown(button,{key:'ArrowDown'})
  expect(first()).toBe('/accounts/2')
  fireEvent.keyDown(button,{key:'ArrowDown'})
  expect(changes).toEqual([['/profiles/01',{version:0,ids:['2','1','3','4','5','6','7','8','9','10']}]])
  release()
  await screen.findByText('순서 저장됨')
  fireEvent.keyDown(button,{key:'Home'})
  await waitFor(() => expect(changes).toHaveLength(2))
  expect(changes[1]).toMatchObject(['/profiles/01',{version:1}])
  expect(first()).toBe('/accounts/1')
})

test('다른 화면과 순서가 충돌하면 덮어쓰지 않고 서버의 최신 목록을 다시 읽는다',async () => {
  const api = createDemo()
  const button = await list(async (path,body,method,key) => {
    if (method === 'PUT') await api(path,{version:0,ids:['3','1','2']},'PUT')
    return api(path,body,method,key)
  })
  fireEvent.keyDown(button,{key:'End'})
  expect((await screen.findByRole('alert')).textContent).toContain('최신 순서')
  await waitFor(() => expect(first()).toBe('/accounts/3'))
  expect(within(screen.getByRole('table')).getAllByRole('link')).toHaveLength(3)
})

test('요청 실패 시 원래 순서를 복구하며 위치 선택과 배치 해제는 확인해야 저장된다',async () => {
  const api = createDemo()
  let writes = 0
  const button = await list(async (path,body,method,key) => {
    if (method === 'PUT' && !writes++) throw new Error('offline')
    return api(path,body,method,key)
  })
  fireEvent.keyDown(button,{key:'End'})
  await screen.findByRole('alert')
  await waitFor(() => expect(first()).toBe('/accounts/1'))
  fireEvent.click(button)
  const field = screen.getByLabelText('배치 위치')
  expect(screen.getByRole<HTMLButtonElement>('button',{name:'이동'}).disabled).toBe(true)
  fireEvent.change(field,{target:{value:'-1'}})
  expect(writes).toBe(1)
  fireEvent.click(screen.getByRole('button',{name:'배치 해제'}))
  await screen.findByText('배치 해제됨')
  expect(writes).toBe(2)
  expect(within(screen.getByRole('table')).getAllByRole('link')).toHaveLength(9)
  expect(screen.queryByRole('alert')).toBeNull()
})
