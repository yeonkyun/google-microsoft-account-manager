import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { CopyValue } from './CopyValue'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('긴 값의 원문을 복사하고 권한이 거부되면 직접 선택할 수 있다', async () => {
  const value = `${'x'.repeat(56)}@example.invalid`
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'))
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<CopyValue label="초대 이메일" value={value} />)
  const copy = screen.getByRole('button', { name: '초대 이메일 복사' })
  fireEvent.click(copy)
  expect(await screen.findByText('복사 완료')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith(value)
  fireEvent.click(copy)
  expect(await screen.findByText('직접 선택해 복사하세요.')).toBeTruthy()
  expect(screen.getByText(value)).toBeTruthy()
})

test('복사한 뒤 기록만 저장되지 않으면 복사 성공과 기록 실패를 함께 알린다', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<CopyValue label="메모" value="확인용" onCopy={vi.fn().mockRejectedValue(new Error('offline'))} />)
  fireEvent.click(screen.getByRole('button', { name: '메모 복사' }))
  expect(await screen.findByText('복사했지만 기록을 저장하지 못했습니다.')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith('확인용')
})
