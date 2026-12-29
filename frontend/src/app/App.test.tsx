import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Demo } from '../stories/Demo'

afterEach(cleanup)

test('잘못된 주소에서 전체 메뉴로 돌아간다', async () => {
  render(<Demo path="/missing" />)
  expect(await screen.findByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: '전체 메뉴로 이동' }))
  expect(screen.getByRole('heading', { name: '전체 메뉴' })).toBeTruthy()
})
