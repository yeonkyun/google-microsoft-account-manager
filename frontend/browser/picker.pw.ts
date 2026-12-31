import {expect, type Locator, test} from '@playwright/test'

const portrait = {width:320,height:568}
const landscape = {width:740,height:360}

// 뷰포트 안에 있어도 고정 메뉴나 모달의 경계 뒤에 가려질 수 있다.
async function exposed(item:Locator) {
  await expect.poll(() => item.evaluate(el => {
    const {left,right,top,bottom} = el.getBoundingClientRect()
    return [top+3,bottom-3].every(y => el.contains(document.elementFromPoint((left+right)/2,y)))
  })).toBe(true)
}

test('관리 계정 목록에서 첫 항목과 마지막 항목을 키보드로 이동하고 화면을 회전해도 선택을 유지한다',async ({page}) => {
  await page.setViewportSize(portrait)
  await page.goto('/iframe.html?viewMode=story&id=orbit-plans--account-search')
  const account = page.getByRole('combobox',{name:'관리 계정'})
  const options = page.getByRole('listbox',{name:'관리 계정'}).getByRole('option')
  await account.press('ArrowUp')
  await expect(options).toHaveCount(128)
  await exposed(options.last())
  await account.press('Home')
  await expect(options.first()).toHaveAttribute('data-active','true')
  await exposed(options.first())
  await page.evaluate(() => window.scrollTo(0,0))
  await account.press('End')
  await exposed(options.last())
  await page.setViewportSize(landscape)
  await expect(options.last()).toHaveAttribute('data-active','true')
  await exposed(account)
  await exposed(options.last())
  const email = await options.last().innerText()
  await account.press('Enter')
  await expect(account).toHaveValue(email)
  await account.press('Tab')
  await expect(page.getByRole('combobox',{name:'요금제'})).toBeFocused()
})

test.describe('터치로 관리 계정 선택',() => {
  test.use({hasTouch:true})
  test('그룹 추가 대화상자에서도 아래쪽 항목을 눌러 선택한다',async ({page}) => {
    await page.setViewportSize({width:320,height:260})
    await page.goto('/iframe.html?viewMode=story&id=orbit-groups--list')
    await page.getByRole('button',{name:'그룹 추가'}).tap()
    const dialog = page.getByRole('dialog')
    const account = dialog.getByRole('combobox',{name:'관리 계정'})
    await account.tap()
    const list = dialog.getByRole('listbox',{name:'관리 계정'})
    await list.evaluate(el => { el.scrollTop = el.scrollHeight })
    const last = list.getByRole('option').last()
    await exposed(account)
    await exposed(last)
    const email = await last.innerText()
    await last.tap()
    await expect(account).toHaveValue(email)
    await expect(dialog).toBeVisible()
  })

  for (const viewport of [portrait,landscape,{width:568,height:280}]) {
    test(`너비 ${viewport.width}px에서 검색 없이 양 끝 항목을 선택한다`,async ({page}) => {
      await page.setViewportSize(viewport)
      await page.goto('/iframe.html?viewMode=story&id=orbit-plans--account-search')
      const account = page.getByRole('combobox',{name:'관리 계정'})
      const list = page.getByRole('listbox',{name:'관리 계정'})
      const options = list.getByRole('option')
      await account.tap()
      await exposed(options.first())
      for (const end of [true,false]) {
        if (!end) await account.tap()
        await list.evaluate((el,bottom) => { el.scrollTop = bottom ? el.scrollHeight:0 },end)
        const item = end ? options.last():options.first()
        await exposed(account)
        await exposed(item)
        const email = await item.innerText()
        await item.tap()
        await expect(account).toHaveValue(email)
        await expect(list).toBeHidden()
      }
    })
  }
})
