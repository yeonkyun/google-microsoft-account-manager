import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Demo } from '../../stories/Demo'

afterEach(cleanup)

test('구매자 등록에서 첫 회차 종료일이 다를 때만 이용 기간 다음 줄에 표시한다',async () => {
  render(<Demo path="/buyers/new" />)
  const period = await screen.findByText(/\d{4}-\d{2}-\d{2} ~ \d{4}-\d{2}-\d{2}/,{selector:'p'})
  expect(period.querySelector('br')?.nextSibling?.textContent).toContain('(첫 회차 종료')
  fireEvent.change(screen.getByRole('combobox',{name:'이용 기간'}),{target:{value:'1'}})
  expect(period.querySelector('br')).toBeNull()
  expect(period.textContent).not.toContain('첫 회차 종료')
})
