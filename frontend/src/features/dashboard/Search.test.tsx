import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { Session } from '../../app/Session'
import { createDemo } from '../../demo/server'
import type { Transport } from '../../shared/http/request'
import { Demo } from '../../stories/Demo'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const input = () => screen.findByRole<HTMLInputElement>('searchbox',{name:'통합 검색'})
const suggestions = () => screen.queryByRole('listbox',{name:'추천 검색어'})

function HistoryControls() {
  const navigate = useNavigate()
  return <><button type="button" onClick={() => navigate(-1)}>뒤로</button>
    <button type="button" onClick={() => navigate(1)}>앞으로</button></>
}

test('뒤로 가면 해당 검색어와 펼친 구매자를 복원하고 다시 앞으로 가도 지운 검색어는 비어 있다',async () => {
  vi.stubGlobal('scrollTo',vi.fn())
  render(<MemoryRouter><HistoryControls /><Session send={createDemo()} demo><App /></Session></MemoryRouter>)
  async function find(value:string) {
    fireEvent.change(await input(),{target:{value}})
    fireEvent.click(screen.getByRole('button',{name:'검색 실행'}))
    await screen.findByRole('heading',{name:`‘${value}’ 검색 결과`})
  }
  const move = (name:string) => fireEvent.click(screen.getByRole('button',{name}))
  const summary = () => screen.findByRole('button',{name:/하늘.*이서진.*요약/})
  await find('하늘')
  fireEvent.click(await summary())
  fireEvent.click(screen.getByRole('link',{name:'홈으로 이동'}))
  await find('orbit.002')
  await screen.findByText('관리 계정 1개')
  move('뒤로')
  await screen.findByRole('heading',{name:'대시보드'})
  move('뒤로')
  await screen.findByRole('heading',{name:'‘하늘’ 검색 결과'})
  expect((await input()).value).toBe('하늘')
  expect((await summary()).getAttribute('aria-expanded')).toBe('true')
  move('앞으로')
  await screen.findByRole('heading',{name:'대시보드'})
  move('앞으로')
  await screen.findByText('관리 계정 1개')
  expect((await input()).value).toBe('orbit.002')
  fireEvent.change(await input(),{target:{value:''}})
  await screen.findByText('검색어를 입력하세요.')
  move('뒤로')
  await screen.findByRole('heading',{name:'대시보드'})
  move('앞으로')
  await screen.findByText('검색어를 입력하세요.')
  expect((await input()).value).toBe('')
})

test('첫 유효 입력 후 플랫폼 자료를 한 번만 조회하고 한글 조합과 공백은 검색하지 않는다',async () => {
  const api = createDemo()
  const paths:string[] = []
  const send:Transport = (path,...args) => {
    paths.push(path)
    return api(path,...args)
  }
  render(<MemoryRouter initialEntries={['/search']}><Session send={send}><App /></Session></MemoryRouter>)
  const box = await input()
  fireEvent.change(box,{target:{value:'   '}})
  fireEvent.compositionStart(box)
  fireEvent.change(box,{target:{value:'하'}})
  fireEvent.keyDown(box,{key:'Enter',isComposing:true})
  expect(suggestions()).toBeNull()
  expect(paths.filter(p => /^\/(buyers|account)/.test(p))).toEqual([])
  fireEvent.compositionEnd(box)
  await screen.findByRole('option',{name:/하\s*늘\s*구매자/})
  fireEvent.change(box,{target:{value:'이서'}})
  expect(screen.getByRole('option',{name:/이서\s*진\s*입금자명/})).toBeTruthy()
  fireEvent.keyDown(box,{key:'Escape'})
  expect(suggestions()).toBeNull()
  expect(box.value).toBe('이서')
  fireEvent.click(box)
  expect(suggestions()).toBeTruthy()
  expect(paths.filter(p => /^\/(buyers|account)/.test(p)).sort()).toEqual(['/account-options?platformId=google','/buyers?platformId=google'])
  fireEvent.blur(box)
  expect(suggestions()).toBeNull()
})

test('네 개까지 추천하고 선택한 값만 완성한 뒤 별도로 전체를 검색한다',async () => {
  render(<Demo path="/search" />)
  const box = await input()
  fireEvent.change(box,{target:{value:'ORBIT.'}})
  const options = await screen.findAllByRole('option')
  expect(options).toHaveLength(4)
  expect(options[0].querySelector('mark')?.textContent).toBe('orbit.')
  expect(box.getAttribute('aria-activedescendant')).toBeNull()
  fireEvent.keyDown(box,{key:'ArrowUp'})
  expect(box.getAttribute('aria-activedescendant')).toBe(options[3].id)
  fireEvent.keyDown(box,{key:'ArrowDown'})
  expect(box.getAttribute('aria-activedescendant')).toBe(options[0].id)
  fireEvent.keyDown(box,{key:'Enter'})
  expect(box.value).toBe('orbit.001@example.invalid')
  expect(suggestions()).toBeNull()
  expect(screen.getByRole('heading',{name:'통합 검색'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'검색 실행'}))
  expect(await screen.findByRole('heading',{name:'‘orbit.001@example.invalid’ 검색 결과'})).toBeTruthy()
})

test('같은 닉네임은 한 번만 제안하고 추천어가 없어도 전체 검색을 유지한다',async () => {
  render(<Demo path="/search" />)
  const box = await input()
  fireEvent.change(box,{target:{value:'하늘'}})
  expect(await screen.findAllByRole('option')).toHaveLength(1)
  fireEvent.change(box,{target:{value:'연장 안내'}})
  expect(suggestions()).toBeNull()
  expect(screen.getByText(/추천어가 없습니다/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'검색 실행'}))
  expect(await screen.findByRole('button',{name:/하늘.*이서진.*요약/})).toBeTruthy()
})

test('추천 자료 조회가 실패해도 전체 검색으로 결과를 볼 수 있다',async () => {
  const api = createDemo()
  const send:Transport = (path,...args) => path.startsWith('/account-options?') ?
    Promise.reject(new Error('조회 실패')):api(path,...args)
  render(<MemoryRouter initialEntries={['/search']}><Session send={send}><App /></Session></MemoryRouter>)
  fireEvent.change(await input(),{target:{value:'orbit.001'}})
  expect((await screen.findByRole('alert')).textContent).toContain('추천어를 불러오지 못했습니다')
  fireEvent.click(screen.getByRole('button',{name:'검색 실행'}))
  expect(await screen.findByText('관리 계정 1개')).toBeTruthy()
})
