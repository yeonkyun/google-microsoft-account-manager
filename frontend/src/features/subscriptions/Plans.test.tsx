import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { PlatformScope } from '../../app/Platform'
import { Session } from '../../app/Session'
import { createDemo } from '../../demo/server'
import { day, shiftDay } from '../../shared/dates'
import { send } from '../../shared/http/request'
import { cardRate, estimate } from '../cash/costs'
import { PlanEditor, Plans } from './Plans'

HTMLDialogElement.prototype.showModal ??= function() { this.open = true }
HTMLDialogElement.prototype.close ??= function() { this.open = false }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('고시 단위에 맞춰 소수 여섯 자리로 반올림하고 저장 범위를 벗어나면 환율을 만들지 않는다', () => {
  const rate = cardRate('128','1','USD')
  expect(rate).toMatchObject({unit:1,rate:'0.007813'})
  expect(estimate('128','USD',rate)).toBe(1)
  expect(cardRate('1.025','1230','KWD').rate).toBe('1200')
  for (const [cost,actual,currency] of [
    ['0','100','USD'],['1','0','USD'],['1','0.1','USD'],['1.1','100','JPY'],['1.234','100','USD'],
    ['1','100','KRW'],['1,00','100','JPY'],['1','100000000','JPY'],['3000000','1','USD'],
  ]) expect(cardRate(cost,actual,currency).rate).toBe('')
})

const change = (label:RegExp,value:string) => fireEvent.change(screen.getByLabelText(label),{target:{value}})
const save = () => screen.getByRole('button',{name:'예상 환율 저장'}) as HTMLButtonElement

test('체험 모드에서는 100엔당 환율만 저장해 요금제를 환산하고 기존 요금과 카드 결제를 유지한다', async () => {
  const api = createDemo()
  const before = await api('/charges?platformId=google')
  await api('/rates',{platformId:'google',currency:'JPY',rate:'9',unit:1,date:day()},'PUT')
  render(<MemoryRouter><Session demo send={api}><PlatformScope><Plans /></PlatformScope></Session></MemoryRouter>)
  await screen.findByText(/약 26,100원/)
  change(/^통화$/,'JPY')
  fireEvent.click(screen.getByRole('button',{name:'환율 계산기'}))
  expect(screen.getByText(/1엔당 9원/)).toBeTruthy()
  change(/^외화 결제액/,'0')
  change(/^카드 청구액/,'22,925')
  expect(save().disabled).toBe(true)
  change(/^외화 결제액/,'2,727')
  expect(screen.getByText(/100엔당 840\.6674원/)).toBeTruthy()
  change(/^환율 기준일/,shiftDay(day(),1))
  expect(save().disabled).toBe(true)
  const date = shiftDay(day(),-1)
  change(/^환율 기준일/,date)
  fireEvent.click(save())
  await screen.findByText(/2,900.*약 24,379원/)
  expect(await api('/rates?platformId=google')).toEqual([{platformId:'google',currency:'JPY',unit:100,rate:'840.6674',date}])
  expect(await api('/rates?platformId=microsoft')).toEqual([])
  expect(await api('/charges?platformId=google')).toEqual(before)
})

test('서버 모드에서 통화를 바꾸면 단위를 다시 계산하고 입력 금액을 제외한 환율만 전송한다', async () => {
  const writes:unknown[] = []
  vi.stubGlobal('fetch',async (path:string,init:RequestInit) => {
    if (path.endsWith('/session')) return Response.json({state:'active'})
    if (path.endsWith('/platforms')) return Response.json([{id:'custom',name:'기타'}])
    if (path.endsWith('/csrf')) return Response.json({token:'example'})
    if (init.body) {
      const body = JSON.parse(String(init.body))
      writes.push({path,method:init.method,body})
      if (writes.length === 1) return Response.json({detail:'환율을 저장하지 못했습니다.'},{status:400})
      return Response.json(body)
    }
    return Response.json([])
  })
  render(<MemoryRouter><Session send={send}><PlatformScope><Plans /></PlatformScope></Session></MemoryRouter>)
  await screen.findByText('등록한 요금제가 없습니다.')
  fireEvent.click(screen.getByRole('button',{name:'환율 계산기'}))
  change(/^외화 결제액/,'12.50')
  change(/^카드 청구액/,'17125')
  expect(save().disabled).toBe(true)
  change(/^결제 통화/,'USD')
  expect(screen.getByText(/1달러당 1,370원/)).toBeTruthy()
  expect(writes).toEqual([])
  fireEvent.click(save())
  expect((await screen.findByRole('alert')).textContent).toContain('저장하지 못했습니다')
  expect(screen.getByDisplayValue('12.50')).toBeTruthy()
  expect(screen.getByDisplayValue('17125')).toBeTruthy()
  fireEvent.click(save())
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const request = {path:'/api/v1/rates',method:'PUT',body:{platformId:'custom',currency:'USD',unit:1,rate:'1370',date:day()}}
  expect(writes).toEqual([request,request])
})

test('요금제 미리보기는 선택한 통화의 저장 환율로 기본 요금만 환산한다',async () => {
  const api = createDemo()
  await api('/rates',{platformId:'google',currency:'USD',rate:'1370',unit:1,date:day()},'PUT')
  render(<MemoryRouter><Session demo send={api}><PlatformScope><PlanEditor /></PlatformScope></Session></MemoryRouter>)
  await screen.findByLabelText('공급사 결제 통화')
  change(/^공급사 결제 통화/,'USD')
  change(/^공급사 기본 요금/,'12.50')
  await screen.findByText(/12\.50.*약 17,125원/)
  change(/^공급사 결제 통화/,'EUR')
  expect(screen.queryByText(/약 17,125원/)).toBeNull()
  expect(screen.getByDisplayValue('12.50')).toBeTruthy()
})
