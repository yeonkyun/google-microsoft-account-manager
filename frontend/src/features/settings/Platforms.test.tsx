import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Demo } from '../../stories/Demo'

afterEach(cleanup)

test('이름으로 플랫폼을 추가하고 중복을 거부하며 이름 변경 후에도 ID를 유지한다', async () => {
  render(<Demo path="/settings/platforms" />)
  const input = await screen.findByRole('textbox', { name: /플랫폼 이름/ })
  const save = () => fireEvent.click(screen.getByRole('button', { name: '플랫폼 추가' }))
  fireEvent.change(input, { target: { value: ' gOogle ' } })
  save()
  expect((await screen.findByRole('alert')).textContent).toContain('이미 등록')
  fireEvent.change(input, { target: { value: 'Acme' } })
  save()
  const row = await screen.findByRole('row', { name: /Acme/ })
  fireEvent.click(within(row).getByRole('button', { name: /수정/ }))
  fireEvent.change(input, { target: { value: 'Acme Korea' } })
  fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
  expect(await screen.findByRole('row', { name: /Acme Korea/ })).toBe(row)
})
