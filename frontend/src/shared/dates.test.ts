import { expect, test } from 'vitest'
import { timestamp } from './dates'

test('열람 시각은 한국 날짜와 초 단위로 표시하고 기존 화면의 분 표시는 유지한다',() => {
  expect(timestamp('2026-12-30T03:00:00Z','second')).toBe('2026-12-30 12:00:00')
  expect(timestamp('2026-12-30T15:00:09.811Z','second')).toBe('2026-12-31 00:00:09')
  expect(timestamp('2026-12-30T15:00:09.811Z')).toBe('2026-12-31 00:00')
})
