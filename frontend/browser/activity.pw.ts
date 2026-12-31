import { expect, test } from '@playwright/test'

test('열람 기록은 뒤집힌 날짜 범위와 조회 결과가 없는 기간을 구분한다',async ({page}) => {
  await page.goto('/iframe.html?viewMode=story&id=orbit-activity--history')
  const filters = page.getByRole('search',{name:'열람 기록 필터'})
  const start = filters.getByLabel('시작일')
  const end = filters.getByLabel('종료일')
  const count = page.getByText(/^조회 결과 /)
  const alert = page.getByRole('alert')
  const message = '종료일은 시작일보다 빠를 수 없습니다.'
  const positions = () => filters.locator('input,select,button:not([data-field] button)').evaluateAll(elements =>
    elements.map(el => el.getBoundingClientRect().toJSON()))
  await expect(count).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await start.fill('2026-12-30')
    await expect(count).toBeVisible()
    const before = await positions()
    await end.fill('2026-12-15')
    await expect(alert).toHaveText(message)
    await expect(count).toBeHidden()
    await expect(page.getByText('조건에 맞는 기록이 없습니다.')).toBeHidden()
    for (const field of [start,end]) {
      await expect(field).toHaveAttribute('aria-invalid','true')
      await expect(field).toHaveAccessibleDescription(message)
    }
    expect(await positions()).toEqual(before)
    await end.fill('2026-12-30')
    await expect(alert).toBeHidden()
    await expect(count).toBeVisible()
    await start.clear()
    await expect(count).toBeVisible()
    await start.fill('2026-12-31')
    await expect(alert).toBeVisible()
    await filters.getByRole('button',{name:'초기화'}).click()
    await expect(alert).toBeHidden()
    for (const field of [start,end]) {
      await expect(field).toHaveValue('')
      await expect(field).not.toHaveAttribute('aria-invalid','true')
    }
  }
})

test('날짜를 타이핑하는 중에는 경고를 보류하고 Enter로 범위를 확인한다',async ({page}) => {
  await page.goto('/iframe.html?viewMode=story&id=orbit-activity--reversed-dates')
  const alert = page.getByRole('alert')
  const end = page.getByLabel('종료일',{exact:true})
  await expect(alert).toBeVisible()
  await end.fill('2026-12-31')
  await expect(alert).toBeHidden()
  // 첫 숫자만 입력하면 연도, 월, 일 중 어느 칸에서도 시작일(12월 30일)보다 앞선다.
  await end.press('1')
  await expect(alert).toBeHidden()
  await expect(page.getByRole('region',{name:'오류 알림'})).toBeHidden()
  await end.press('Enter')
  await expect(alert).toBeVisible()
})
