import {expect, test} from '@playwright/test'

test('계정 목록에서 표와 카드, 태블릿과 PC를 오가도 같은 행의 상세 링크로 이동한다',async ({page}) => {
  await page.setViewportSize({width:767,height:990})
  await page.goto('/iframe.html?viewMode=story&id=orbit-accounts--list')
  const table = page.getByRole('table',{name:'계정 관리'})
  const account = table.getByRole('link',{name:'orbit.004@example.invalid 상세'})
  await expect(table.locator('thead th')).toHaveCount(2)
  await account.focus()
  for (const [width,count] of [[768,5],[1280,6],[1279,5],[740,2]]) {
    await page.setViewportSize({width,height:width === 740 ? 360:990})
    await expect(table.locator('thead th')).toHaveCount(count)
    await expect(account).toBeFocused()
  }
  await expect.poll(() => account.evaluate(el => {
    const {left,right,top,bottom} = el.getBoundingClientRect()
    return [top+3,bottom-3].every(y => el.contains(document.elementFromPoint((left+right)/2,y)))
  })).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading',{level:1})).toHaveText('orbit.004@example.invalid')
})

test('회전 후에도 만료 목록의 연장 버튼을 실행하고 열린 창의 초점은 유지한다',async ({page}) => {
  await page.setViewportSize({width:820,height:1180})
  await page.goto('/iframe.html?viewMode=story&id=orbit-buyers--expiring')
  const table = page.getByRole('table',{name:'만료 예정 구매자'})
  const renew = table.getByRole('button',{name:/ 연장$/}).first()
  await expect(table.locator('thead th')).toHaveCount(2)
  await renew.focus()
  await page.setViewportSize({width:1180,height:820})
  await expect(table.locator('thead th')).toHaveCount(6)
  await expect(renew).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog',{name:/이용 연장/})
  await expect(dialog).toBeVisible()
  await page.setViewportSize({width:820,height:1180})
  await expect(table.locator('thead th')).toHaveCount(2)
  await expect(dialog.locator(':focus')).toHaveCount(1)
})
