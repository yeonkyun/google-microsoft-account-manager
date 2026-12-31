import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Demo } from '../../stories/Demo'

afterEach(cleanup)

test('계정 상세에서 현재 구성원의 자리와 가입 상태를 확인하고 구매자나 그룹으로 이동한다',async () => {
  render(<Demo path="/accounts/2" />)
  const table = within(await screen.findByRole('table',{name:'가족 그룹 구성원 2명'}))
  expect(table.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['자리','구성원','가입 상태'])
  const member = table.getByRole('row',{name:/하늘/})
  expect(within(member).getAllByRole('cell').map(c => c.textContent)).toEqual(['1','하늘','가입 완료'])
  expect(within(member).getByRole('link').getAttribute('href')).toContain('/buyers/buyer-00127')
  expect(table.getByRole('row',{name:/다솔/}).textContent).toContain('수락 대기')
  expect(screen.getByRole('link',{name:'그룹 02 상세'}).getAttribute('href')).toContain('/groups/2')
})

test('계정 문제가 있으면 영향 확인 안내와 구성원별 가입 상태를 함께 표시한다',async () => {
  render(<Demo path="/accounts/3" />)
  const table = await screen.findByRole('table',{name:'영향을 확인할 구성원 3명'})
  expect(within(table).getByText('가입 확인 필요')).toBeTruthy()
  expect(screen.getByText(/각 구성원의 실제 이용 상태/)).toBeTruthy()
})

test('구매자 연결이 없는 구성원은 그룹 상세로 이동한다',async () => {
  render(<Demo path="/accounts/4" />)
  const table = await screen.findByRole('table',{name:/구성원/})
  const member = within(table).getByRole('link',{name:/샛별 그룹 상세/})
  expect(member.getAttribute('href')).toBe(screen.getByRole('link',{name:'그룹 04 상세'}).getAttribute('href'))
})

test('가족 그룹이 없는 계정에는 구성원 표를 만들지 않는다',async () => {
  render(<Demo path="/accounts/11" />)
  await screen.findByRole('link',{name:'계정 수정'})
  expect(screen.queryByRole('table',{name:/구성원/})).toBeNull()
})
