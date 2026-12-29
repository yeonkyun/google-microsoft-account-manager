import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Button } from './Button'
import { SelectField, TextField } from './Field'

afterEach(cleanup)

test('폼에서 일반 버튼은 제출하지 않고 저장 버튼만 제출한다', () => {
  let count = 0
  render(
    <form onSubmit={event => { event.preventDefault(); count++ }}>
      <Button>다시 선택</Button>
      <Button type="submit">저장</Button>
    </form>,
  )
  fireEvent.click(screen.getByRole('button', { name: '다시 선택' }))
  expect(count).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: '저장' }))
  expect(count).toBe(1)
})

test('처리 중에는 다시 실행되지 않고 완료 후 다시 누를 수 있다', () => {
  let count = 0
  const action = () => { count++ }
  const view = render(<Button loading onClick={action}>저장</Button>)
  const button = screen.getByRole('button', { name: '저장', busy: true })
  fireEvent.click(button)
  expect(count).toBe(0)
  view.rerender(<Button onClick={action}>저장</Button>)
  fireEvent.click(button)
  expect(count).toBe(1)
})

test('한 필드에만 오류를 연결하고 오류가 사라져도 입력한 값을 유지한다', () => {
  const form = (error?: string) => (
    <>
      <TextField label="계정 이메일" hint="계정에 사용할 주소" error={error} />
      <TextField label="복구 이메일" hint="선택 사항" />
    </>
  )
  const view = render(form())
  const field = screen.getByRole('textbox', { name: '계정 이메일', description: '계정에 사용할 주소' })
  fireEvent.change(field, { target: { value: 'orbit' } })
  view.rerender(form('주소를 확인하세요'))
  expect(screen.getByRole('textbox', { description: '주소를 확인하세요' })).toBe(field)
  expect(field.getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('textbox', { name: '복구 이메일', description: '선택 사항' })).not.toBe(field)
  view.rerender(form())
  expect(field.hasAttribute('aria-invalid')).toBe(false)
  expect(screen.getByDisplayValue('orbit')).toBe(field)
})

test('필터 모양으로 바뀌어도 선택값과 접근 가능한 이름을 유지한다', () => {
  const select = (compact: boolean) => (
    <SelectField label="플랫폼" compact={compact}>
      <option value="a">Google</option>
      <option value="b">Microsoft</option>
    </SelectField>
  )
  const view = render(select(false))
  fireEvent.change(screen.getByLabelText('플랫폼'), { target: { value: 'b' } })
  view.rerender(select(true))
  expect(screen.getByRole('combobox', { name: '플랫폼' })).toBe(screen.getByDisplayValue('Microsoft'))
})
