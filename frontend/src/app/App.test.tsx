import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { MemoryRouter } from 'react-router'
import { createDemo } from '../demo/server'
import { mapAccounts, parseTable } from '../features/accounts/import'
import type { Results } from '../features/accounts/model'
import type { Subscription } from '../features/subscriptions/model'
import { day,shiftDay } from '../shared/dates'
import type { Transport } from '../shared/http/request'
import { Demo } from '../stories/Demo'
import { App } from './App'
import { Session } from './Session'

afterEach(cleanup)

test.each(['/session','/platforms'])('%s 응답 전에는 자리만 유지하고 업무 요청이나 조작은 허용하지 않는다',async path => {
  const calls:string[] = []
  const send:Transport = async url => {
    calls.push(url)
    if (url === path) return new Promise(() => {})
    return { state:'active',name:'예시 운영자' }
  }
  render(<MemoryRouter initialEntries={['/accounts']}><Session send={send}><App /></Session></MemoryRouter>)
  const status = await screen.findByText(path === '/session' ? /로그인 상태/ : /플랫폼을 불러오는 중/)
  expect(status.getAttribute('role')).toBe('status')
  expect(document.querySelector('[aria-busy=true]')).toBeTruthy()
  expect(document.querySelector('a,button,input,select')).toBeNull()
  await waitFor(() => expect(calls).toEqual(path === '/session' ? ['/session'] : ['/session','/platforms']))
})

test.each([
  ['/plans','요금제','환율 계산기'],
  ['/activity','열람 기록','기록 검색'],
  ['/cash','거래 내역','실제 입금'],
  ['/groups','그룹별 자리 현황','전체 그룹'],
  ['/subscriptions','계정별 구독','전체 구독'],
  ['/buyers/expiring','만료 예정 구매자','알림 설정'],
  ['/quotes','관리 계정 선택','예상 이용료'],
  ['/settings/reminders','운영 계정의 구독 알림','구매자 만료 알림'],
  ['/tasks','오늘 할 일','조치 필요'],
])('%s 조회 중에 제목과 표를 남기고 0건이나 빈 결과를 먼저 표시하지 않는다',async (path,title,label) => {
  render(<Demo path={path} loading />)
  const table = await screen.findByRole('table',{name:title})
  expect(table.getAttribute('aria-busy')).toBe('true')
  expect(screen.getByText(label)).toBeTruthy()
  expect(document.querySelector('main')?.textContent).not.toMatch(/0[건개석명원]|배정 가능한 상품과 날짜를 확인하세요/)
})

test.each([
  ['/accounts/1','계정 정보','브라우저 프로필'],
  ['/accounts/1/edit','계정 수정','기본 정보'],
  ['/profiles','브라우저 프로필','전체 계정 보기'],
  ['/subscriptions/1','결제와 제공 기간','구독 일정'],
  ['/subscriptions/new','구독 추가','결제와 혜택 일정'],
  ['/subscriptions/new','구독 추가','관리 계정'],
  ['/subscriptions/1/edit','구독 수정','결제와 혜택 일정'],
  ['/plans/1/edit','요금제 수정','상품 정보'],
  ['/plans/new','요금제 등록','연결할 알림'],
  ['/plans/new','요금제 등록','공급사 기본 요금'],
  ['/subscriptions/1/edit','구독 수정','적용 혜택'],
  ['/groups/1','구성원과 배정','자리 사용'],
  ['/buyers/buyer-00127','초대와 가입','입금 내역'],
  ['/buyers/new','구매자 등록','구매자 정보'],
])('%s 응답 전에도 상세나 등록 화면의 구조가 보인다',async (path,title,label) => {
  render(<Demo path={path} loading />)
  await screen.findByRole('heading',{name:title})
  expect(await screen.findByText(label)).toBeTruthy()
  expect(document.querySelector('main [aria-busy=true]')).toBeTruthy()
  expect(document.querySelector('main button[type=submit]:enabled')).toBeNull()
  expect(document.querySelector('main')?.textContent).not.toMatch(/없습니다|찾을 수 없|0명|0원/)
})

test('구매자 상세의 조회 중에도 초대 및 결제 영역에서 금액을 추측하거나 저장을 허용하지 않는다',async () => {
  render(<Demo path="/buyers/buyer-00127" loading />)
  expect((await screen.findByRole('table',{name:'입금자'})).getAttribute('aria-busy')).toBe('true')
  expect(screen.queryByRole('button',{name:'이용 연장'})).toBeNull()
  expect((screen.getByRole('button',{name:'초대 관리'}) as HTMLButtonElement).disabled).toBe(true)
  expect(document.querySelector('main')?.textContent).not.toMatch(/0원|미등록|발송 전/)
})

test('대시보드 로딩 중 패널과 링크는 유지하고 결과가 없는 것처럼 안내하지 않는다',async () => {
  render(<Demo loading />)
  const metrics = await screen.findByRole('region',{name:'운영 현황'})
  expect(metrics.getAttribute('aria-busy')).toBe('true')
  for (const name of ['만료 예정 구매자','오늘 할 일']) expect(screen.getByRole('table',{name}).getAttribute('aria-busy')).toBe('true')
  expect(screen.getByRole('heading',{name:'상품별 배정 후보'})).toBeTruthy()
  expect(screen.getByRole('link',{name:'월말까지 결제 예정'})).toBeTruthy()
  expect(document.querySelector('main')?.textContent).not.toMatch(/0[개명건원석]|배정 가능한 자리가 없습니다|알림이 꺼져|결제가 없습니다/)
})

test('환율 응답이 늦으면 입출금만 기다리고 계정 현황은 먼저 보여 준다',async () => {
  const api = createDemo()
  let finish!:()=>void
  const wait = new Promise<void>(resolve => { finish = resolve })
  const send:Transport = async (path,...args) => {
    if (path.startsWith('/rates?')) await wait
    return api(path,...args)
  }
  render(<MemoryRouter><Session send={send} demo><App /></Session></MemoryRouter>)
  await screen.findByRole('link',{name:/계정.*128/})
  const ledger = screen.getByRole('region',{name:'이번 달 입출금'})
  expect(ledger.getAttribute('aria-busy')).toBe('true')
  expect(ledger.textContent).not.toMatch(/[0-9,]+원|남은 결제가 없습니다/)
  finish()
  await screen.findByRole('link',{name:/환불 완료.*원/})
  expect(ledger.getAttribute('aria-busy')).toBe('false')
})

test('통합 검색에서 각 결과 표가 응답을 따로 기다린다',async () => {
  render(<Demo loading path="/search" />)
  fireEvent.change(await screen.findByRole('searchbox',{name:'통합 검색'}),{target:{value:'하늘'}})
  fireEvent.click(screen.getByRole('button',{name:'검색 실행'}))
  for (const name of ['구매자','관리 계정']) expect((await screen.findByRole('table',{name})).getAttribute('aria-busy')).toBe('true')
  expect(document.querySelector('main')?.textContent).not.toMatch(/0[명개]|일치하는/)
})

test('월말까지 예정이 없어도 결제일이 지난 구독은 정산 화면과 같은 건수로 표시한다',async () => {
  const api = createDemo()
  const [sub] = await api('/subscriptions?platformId=google') as Subscription[]
  const send:Transport = (path,...args) => path.startsWith('/subscriptions?')
    ? Promise.resolve([{...sub,deal:'regular',nextBill:shiftDay(day(),-1)}]):api(path,...args)
  render(<MemoryRouter><Session send={send} demo><App /></Session></MemoryRouter>)
  const card = await screen.findByRole('link',{name:/월말까지 결제 예정.*기한 지난 결제 1건/})
  expect(card.textContent).toContain('기한 지난 결제 1건')
  expect(card.textContent).not.toContain('이번 달 남은 결제가 없습니다.')
  fireEvent.click(card)
  expect(await screen.findByRole('heading',{name:'기한 지난 결제 1건'})).toBeTruthy()
})

test('이용 안내에 체험 데이터의 한계를 밝히고 선택한 플랫폼의 업무로 이동한다',async () => {
  render(<Demo path="/guide?platform=microsoft" />)
  await screen.findByRole('heading',{name:'이용 안내'})
  expect(await screen.findByText(/새로고침하면 변경 내용이 사라집니다/)).toBeTruthy()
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

test('경로 뒤에 슬래시가 있어도 설정의 제목과 상위 경로의 플랫폼을 유지한다', async () => {
  render(<Demo path="/settings/channels/?platform=microsoft" />)
  const trail = await screen.findByRole('navigation',{name:'이동 경로'})
  expect(trail.querySelector('h1')?.textContent).toBe('연락 채널')
  expect(within(trail).getByRole('link',{name:'설정'}).getAttribute('href')).toBe('/settings?platform=microsoft')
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

test('가져온 계정의 신규 배정만 중지해도 여러 줄 메모와 원본 열을 보존한다',async () => {
  const send = createDemo()
  const csv = '계정 이메일,계정 이름,메모\r\nline@example.invalid,"첫\n둘","a,b\nc"'
  const rows = mapAccounts(parseTable(csv),[0,1,-1,-1,-1,2],true)
  await send('/accounts/import',{platformId:'google',rows})
  const {items:[{id}]} = await send('/accounts/search',{platformId:'google',query:'line@',page:1,size:10}) as Results
  const path = `/accounts/${id}`
  render(<MemoryRouter initialEntries={[`${path}/edit`]}><Session send={send} demo><App /></Session></MemoryRouter>)
  fireEvent.click(await screen.findByRole('switch',{name:'신규 배정 허용'}))
  fireEvent.click(screen.getByRole('button',{name:'변경 저장'}))
  await screen.findByText('계정 정보')
  expect(await send(path)).toMatchObject({allowNew:false,memo:'a,b\nc',name:'첫\n둘'})
  await send('/session/confirm',{action:'export',target:'google/accounts'})
  expect(await send('/exports',{platformId:'google',kind:'accounts',ids:[id],columns:['메모']})).toEqual([['메모'],['a,b\nc']])
  fireEvent.click(screen.getByRole('link',{name:'계정 수정'}))
  expect((await screen.findByLabelText('메모') as HTMLTextAreaElement).value).toBe('a,b\nc')
})

test('플랫폼 메뉴에서 취소하면 상세를 유지하고 전환하면 새 목록을 열고 선택기로 돌아간다',async () => {
  render(<Demo path="/accounts/1" />)
  await screen.findByText('계정 정보')
  const picker = screen.getByRole('combobox',{name:/플랫폼 선택.*Google/})
  fireEvent.click(picker)
  expect(screen.getByRole('option',{name:'Google'}).getAttribute('aria-selected')).toBe('true')
  fireEvent.keyDown(picker,{key:'ArrowDown'})
  expect(picker.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option',{name:'Microsoft'}).id)
  fireEvent.keyDown(picker,{key:'Escape'})
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(document.activeElement).toBe(picker)
  expect(screen.getByText('계정 정보')).toBeTruthy()
  fireEvent.keyDown(picker,{key:'ArrowDown'})
  fireEvent.keyDown(picker,{key:'Enter'})
  await screen.findByText('등록한 계정이 없습니다.')
  expect(document.activeElement).toBe(screen.getByRole('combobox',{name:/플랫폼 선택.*Microsoft/}))
})
