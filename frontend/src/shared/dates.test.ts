import { expect, test } from 'vitest'
import { shiftMonth, timestamp } from './dates'

test('열람 시각은 한국 날짜와 초 단위로 표시하고 기존 화면의 분 표시는 유지한다',() => {
  expect(timestamp('2026-12-30T03:00:00Z','second')).toBe('2026-12-30 12:00:00')
  expect(timestamp('2026-12-30T15:00:09.811Z','second')).toBe('2026-12-31 00:00:09')
  expect(timestamp('2026-12-30T15:00:09.811Z')).toBe('2026-12-31 00:00')
})

test('연도와 월을 옮길 때 초기 세기와 윤년, 월말을 지킨다',() => {
  expect(shiftMonth('0001-01-31',1)).toBe('0001-02-28')
  expect(shiftMonth('0100-01-31',-1)).toBe('0099-12-31')
  expect(shiftMonth('1899-12-31',2)).toBe('1900-02-28')
  expect(shiftMonth('2000-01-31',1)).toBe('2000-02-29')
  expect(shiftMonth('2000-02-29',1200)).toBe('2100-02-28')
  expect(shiftMonth('2024-02-29',-12)).toBe('2023-02-28')
  expect(shiftMonth('2026-12-31',12)).toBe('2027-12-31')
})
