import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Demo } from '../stories/Demo'

afterEach(cleanup)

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
