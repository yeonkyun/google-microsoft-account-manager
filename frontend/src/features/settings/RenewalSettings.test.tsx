import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { Session } from '../../app/Session'
import { createDemo } from '../../demo/server'
import { defaultMessage, renewalMessage } from './renewalMessage'

HTMLDialogElement.prototype.showModal ??= function() { this.open = true }
HTMLDialogElement.prototype.close ??= function() { this.open = false }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('구독마다 다른 만료일과 차감액을 반영하고 인사말과 합계를 한 번만 쓴다',() => {
  const a = {name:'구독 A',expiry:'2027-01-31',start:'2027-02-01',end:'2027-04-30',amount:14400,months:3,credit:0}
  const b = {...a,name:'구독 B',expiry:'2027-02-09',start:'2027-02-10',end:'2027-05-09',amount:8900,credit:100}
  const text = renewalMessage(defaultMessage,'하늘',[a,b])
  expect(text.match(/하늘님/g)).toHaveLength(1)
  expect(text).toContain('2027년 1월 31일에 만료됩니다.\n\n3개월 연장 시 2027년 4월 30일까지')
  expect(text).toContain('2027년 2월 9일에 만료됩니다.\n\n3개월 연장 시 2027년 5월 9일까지')
  expect(text).toContain('8,900원입니다.\n초대 차액 100원')
  expect(text.match(/23,300원/g)).toHaveLength(1)
  expect(text.match(/연장 희망 시 연락 주세요/g)).toHaveLength(1)
  expect(renewalMessage('{$구매자}님 {$구독명} {$만료일} {$기간}개월 {$금액}원','하늘',[a]))
    .toBe('하늘님 구독 A 2027년 1월 31일 3개월 14,400원')
})

test('저장한 플랫폼의 안내문을 연장 조건에 맞춰 복사하고 입금은 다시 확인한다',async () => {
  const send = createDemo()
  const page = (path:string) => render(<MemoryRouter initialEntries={[path]}><Session send={send} demo><App /></Session></MemoryRouter>)
  const settings = page('/settings/renewal-message')
  const input = await screen.findByRole('textbox',{name:'안내문 내용'}) as HTMLTextAreaElement
  const save = screen.getByRole('button',{name:'안내문 저장'}) as HTMLButtonElement
  fireEvent.change(input,{target:{value:'{$오타}'}})
  expect(save.disabled).toBe(true)
  fireEvent.change(input,{target:{value:'{$구매자님}\n{$구독이름} {$기간} '}})
  fireEvent.click(screen.getByRole('button',{name:'{$연장금액}'}))
  expect(input.value).toBe('{$구매자님}\n{$구독이름} {$기간} {$연장금액}')
  fireEvent.click(screen.getByRole('checkbox',{name:'가상 구독 두 건으로 보기'}))
  expect(screen.getByText(/연장 합계는 23,400원/)).toBeTruthy()
  fireEvent.click(save)
  await screen.findByText('연장 안내문을 저장했습니다.')
  settings.unmount()
  await expect(send('/platforms/microsoft/renewal-message')).resolves.toMatchObject({template:null,version:0})
  await expect(send('/platforms/google/renewal-message',{template:'다른 문구',version:0},'PATCH')).rejects.toMatchObject({status:409})
  const before = await send('/buyers?platformId=google')
  page('/buyers/buyer-00127')
  fireEvent.click(await screen.findByRole('button',{name:'이용 연장'}))
  const dialog = within(await screen.findByRole('dialog'))
  const preview = () => dialog.getByRole('textbox',{name:'안내문'}) as HTMLTextAreaElement
  await dialog.findByRole('textbox',{name:'안내문'})
  expect(preview().value).toBe('하늘님\nGoogle AI Pro 5TB 1개월 4,800원')
  expect(dialog.getByText('4,800원 × 1개월')).toBeTruthy()
  expect(dialog.getAllByRole('radio')).toHaveLength(6)
  fireEvent.click(dialog.getByRole('radio',{name:'3개월'}))
  const paid = dialog.getByRole('checkbox',{name:'입금을 확인했습니다'}) as HTMLInputElement
  fireEvent.click(paid)
  expect(dialog.getByDisplayValue('14400')).toBeTruthy()
  fireEvent.click(dialog.getByRole('checkbox',{name:/YouTube Premium/}))
  expect(dialog.getByRole('heading',{name:'연장 합계 23,400원'})).toBeTruthy()
  expect(dialog.getByText('(4,800원 + 3,000원) × 3개월')).toBeTruthy()
  expect(paid.checked).toBe(false)
  expect((dialog.getByRole('button',{name:'입금 및 연장 확정'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(dialog.getByRole('radio',{name:'직접 입력'}))
  const months = dialog.getByRole('spinbutton',{name:'개월 수'})
  fireEvent.change(months,{target:{value:13}})
  expect(dialog.queryByRole('button',{name:'안내문 복사'})).toBeNull()
  expect(dialog.queryByText(/4,800원 \+ 3,000원/)).toBeNull()
  fireEvent.change(months,{target:{value:2}})
  expect(dialog.getByText('(4,800원 + 3,000원) × 2개월')).toBeTruthy()
  expect(preview().value).toBe('하늘님\nGoogle AI Pro 5TB 2개월 9,600원\n\nYouTube Premium 2개월 6,000원\n\n연장 합계는 15,600원입니다.')
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{clipboard:{writeText}})
  fireEvent.click(dialog.getByRole('button',{name:'안내문 복사'}))
  await dialog.findByText('복사했습니다.')
  expect(writeText).toHaveBeenCalledWith(preview().value)
  expect(await send('/buyers?platformId=google')).toEqual(before)
})
