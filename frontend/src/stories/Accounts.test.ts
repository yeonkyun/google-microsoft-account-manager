import { fireEvent, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Conflict } from './Accounts.stories'

test('충돌을 대조한 뒤 내 메모만 바꾸고 다른 화면의 상태와 신규 배정 중지를 유지한다', async () => {
  await Conflict.run()
  fireEvent.click(screen.getByRole('button',{name:/최신 버전/}))
  expect(screen.getByDisplayValue('구매자에게 연락 완료')).toBeTruthy()
  expect(screen.getByDisplayValue('대한민국')).toBeTruthy()
  expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false')
  expect(screen.getByDisplayValue('정지')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'변경 저장'}))
  expect(await screen.findByText('계정 정보')).toBeTruthy()
  expect(screen.getByText('중지')).toBeTruthy()
})
