import {expect, type Locator, test} from '@playwright/test'

async function exposed(control:Locator) {
  await expect.poll(() => control.evaluate(el => {
    const {left,right,top,bottom} = el.getBoundingClientRect()
    return [top+3,bottom-3].every(y => el.contains(document.elementFromPoint((left+right)/2,y)))
  })).toBe(true)
}

test.use({hasTouch:true})

test('위치 창에서 맨 끝으로 옮긴 계정에 다시 초점을 두고 키보드로 이어서 이동한다',async ({page}) => {
  await page.setViewportSize({width:320,height:568})
  await page.goto('/iframe.html?viewMode=story&id=orbit-accounts--profiles')
  const grip = page.getByRole('button',{name:/orbit.001.*순서 이동/})
  const dialog = page.getByRole('dialog',{name:'계정 위치'})
  await grip.tap()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(grip).toBeFocused()
  await grip.tap()
  await dialog.getByLabel('배치 위치').selectOption('9')
  await dialog.getByRole('button',{name:'이동',exact:true}).tap()
  await expect(page.getByText('순서 저장됨')).toBeVisible()
  await expect(grip).toBeFocused()
  await expect(grip).toHaveAttribute('aria-description',/^현재 10번/)
  await exposed(grip)
  await page.keyboard.press('ArrowUp')
  await expect(grip).toHaveAttribute('aria-description',/^현재 9번/)
  await expect(grip).toHaveAttribute('aria-disabled','false')
  await page.keyboard.press('Enter')
  await dialog.getByLabel('배치 위치').selectOption('0')
  await page.setViewportSize({width:740,height:360})
  await dialog.getByRole('button',{name:'이동',exact:true}).press('Enter')
  await expect(grip).toBeFocused()
  await expect(grip).toHaveAttribute('aria-description',/^현재 1번/)
  await exposed(grip)
})

test('가로 화면에서 긴 프로필명을 선택해도 탭과 선택기가 하단 메뉴 위 한 줄에 보인다',async ({page}) => {
  await page.setViewportSize({width:740,height:360})
  await page.goto('/iframe.html?viewMode=story&id=orbit-accounts--profiles')
  await page.getByRole('button',{name:'프로필 추가'}).tap()
  const name = '가상 계정 분류 '.repeat(7).trim()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('프로필 이름').fill(name)
  await dialog.getByRole('button',{name:'저장'}).tap()
  const choice = page.getByRole('combobox',{name:'프로필 선택'})
  const tab = page.getByRole('tab',{name:/로컬/})
  await expect(choice.locator('option:checked')).toContainText(name)
  for (const [width,height] of [[740,360],[568,320]]) {
    await page.setViewportSize({width,height})
    await exposed(tab)
    await exposed(choice)
    const tabBottom = await tab.evaluate(el => el.getBoundingClientRect().bottom)
    const choiceBottom = await choice.evaluate(el => el.getBoundingClientRect().bottom)
    expect(Math.abs(tabBottom-choiceBottom)).toBeLessThanOrEqual(2)
    expect(await choice.evaluate(el => getComputedStyle(el).textOverflow)).toBe('ellipsis')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})
