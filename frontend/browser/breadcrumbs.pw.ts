import { expect, test } from '@playwright/test'

test('이동 경로를 키보드로 펼치고 상위 목록을 연다',async ({page}) => {
  await page.goto('/iframe.html?viewMode=story&id=orbit-navigation--breadcrumbs')
  const nav = page.getByRole('navigation',{name:'이동 경로'})
  const list = nav.getByRole('link',{name:'계정 관리'})
  await expect(nav.locator('[aria-current=page]')).toHaveText('계정 수정')
  await expect(list).toHaveCount(0)
  await nav.getByRole('button',{name:'중간 경로 펼치기'}).press('Enter')
  await expect(list).toBeFocused()
  await expect(page.getByRole('heading',{name:'계정 수정',exact:true})).toBeVisible()
  for (const width of [1920,1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect(nav.locator('[aria-current=page]')).toBeInViewport({ratio:1})
    const start = await nav.evaluate(el => el.getBoundingClientRect().left)
    await expect.poll(() => page.locator('main h1').first().evaluate(el => el.getBoundingClientRect().left)).toBeCloseTo(start,0)
  }
  await list.press('Enter')
  await expect(nav.locator('[aria-current=page]')).toHaveText('계정 관리')
  await expect(page.getByRole('table',{name:'계정 관리'})).toBeVisible()
  await nav.getByRole('link',{name:'홈으로 이동'}).click()
  await expect(page.getByRole('heading',{name:'대시보드'})).toBeVisible()
  await expect(nav).toHaveCount(0)
})
