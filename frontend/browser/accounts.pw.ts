import {expect, type Page, test} from '@playwright/test'

async function accounts(page:Page, story='list') {
  await page.goto(`/iframe.html?viewMode=story&id=orbit-accounts--${story}`)
  const table = page.getByRole('table',{name:'계정 관리'})
  if (story === 'empty') await expect(page.getByText('등록한 계정이 없습니다.')).toBeVisible()
  else await expect(table).toBeVisible()
  if (story === 'list') await expect(table.getByRole('link',{name:/orbit.001.*상세/})).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return table
}

test('계정 도구는 목록에 머물며 체크와 전체 해제 때 첫 행을 밀어내지 않는다',async ({page}) => {
  const table = await accounts(page)
  const panel = table.locator('..')
  const main = page.getByRole('main')
  const button = (name:string) => panel.getByRole('button',{name,exact:true})
  const first = table.getByRole('checkbox',{name:/orbit.001/})
  for (const width of [320,360,390,767,768,820,1024,1280,1440,1920]) {
    await page.setViewportSize({width,height:945})
    await expect.poll(() => main.evaluate(el => {
      const actions = Array.from(el.querySelectorAll('header a[href*="/accounts/"]'))
      const row = actions.map(a => a.getBoundingClientRect())
      return row.length === 3 && row.every(r => r.top === row[0].top && r.height === row[0].height)
    }),{message:`계정 등록 작업 ${width}`}).toBe(true)
    await button('계정 선택').click()
    await expect(first).toBeVisible()
    const layout = () => panel.evaluate(el => {
      const top = el.querySelector('tbody tr')?.getBoundingClientRect().top
      const tools = Array.from(el.querySelectorAll(':scope > div:has(input[type="search"]) button'))
      return [top,...tools.map(b => b.getBoundingClientRect().toJSON())]
    })
    const before = await layout()
    expect(before).toHaveLength(5)
    await first.check()
    await expect(panel.getByText('1개 선택')).toBeVisible()
    expect(await layout()).toEqual(before)
    await button('모두 해제').click()
    await expect(first).not.toBeChecked()
    await expect(button('프로필에 배치')).toBeDisabled()
    expect(await layout()).toEqual(before)
    await button('선택 취소').click()
    await expect(first).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
  }
})

test('계정 선택 중에는 다른 열도 선택만 바꾸고 취소하면 행 전체로 상세를 연다',async ({page,browserName}) => {
  const table = await accounts(page)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const rows = table.locator('tbody tr')
  const boxes = table.getByRole('checkbox')
  const layout = () => rows.first().evaluate(row => [row.getBoundingClientRect().height,...Array.from(row.children,cell => {
    const {left,width} = cell.getBoundingClientRect()
    return [left,width]
  })])
  const before = await layout()
  await button('계정 선택').click()
  await expect(table.getByRole('link')).toHaveCount(0)
  expect(await layout()).toEqual(before)
  await boxes.first().press('Space')
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  await expect(boxes.nth(1)).toBeFocused()
  await button('다음 페이지').click()
  await expect(boxes.first()).toHaveAccessibleName(/orbit.011/)
  await rows.first().click()
  await expect(page.getByText('2개 선택')).toBeVisible()
  await button('프로필에 배치').click()
  await expect(page.getByRole('dialog')).toContainText('선택한 2개')
  await page.keyboard.press('Escape')
  const row = rows.nth(1)
  const status = await row.evaluate(row => {
    const cell = row.querySelectorAll('td')[2].getBoundingClientRect()
    return {x:cell.left-row.getBoundingClientRect().left+16,y:24}
  })
  await row.click({position:status})
  await expect(boxes.nth(1)).toBeChecked()
  await expect(page.getByText('3개 선택')).toBeVisible()
  await boxes.nth(1).click()
  await expect(page.getByText('2개 선택')).toBeVisible()
  await button('선택 취소').click()
  await expect(row.getByRole('link',{name:/orbit.012.*상세/})).toBeVisible()
  await row.click({position:status})
  await expect(page.getByRole('heading',{name:'orbit.012@example.invalid'})).toBeVisible()
})

test('계정 선택과 해제 후 키보드 초점을 유지하고 고른 행만 내보낸다',async ({page}) => {
  const table = await accounts(page)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await button('계정 선택').press('Enter')
  await expect(button('선택 취소')).toBeFocused()
  await expect(button('내보내기')).toBeDisabled()
  const first = table.getByRole('checkbox',{name:/orbit.001/})
  await first.press('Space')
  await button('내보내기').press('Enter')
  const dialog = page.getByRole('dialog',{name:'계정 내보내기'})
  await expect(dialog.getByRole('button',{name:'1행 다운로드'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button('내보내기')).toBeFocused()
  await button('모두 해제').press('Space')
  await expect(button('선택 취소')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button('계정 선택')).toBeFocused()
  await expect(first).toHaveCount(0)
})

test('320px 터치에서 프로필 배치와 취소, 로딩과 빈 계정 목록에서도 도구를 유지한다',async ({browser,baseURL}) => {
  const context = await browser.newContext({baseURL,hasTouch:true,viewport:{width:320,height:720}})
  try {
    const page = await context.newPage()
    const button = (name:string) => page.getByRole('button',{name,exact:true})
    for (const state of ['loading','empty']) {
      await accounts(page,state)
      await expect(button('계정 선택')).toBeDisabled()
      await expect(button('내보내기')).toBeDisabled()
    }
    const table = await accounts(page)
    await button('계정 선택').tap()
    const first = table.getByRole('checkbox',{name:/orbit.001/})
    const row = table.locator('tbody tr').first()
    const width = await row.evaluate(el => el.getBoundingClientRect().width)
    await row.tap({position:{x:width-16,y:42}})
    await expect(first).toBeChecked()
    await row.tap({position:{x:width-54,y:42}})
    await expect(first).not.toBeChecked()
    await first.tap()
    await button('프로필에 배치').tap()
    const dialog = page.getByRole('dialog',{name:'프로필에 배치'})
    await expect(dialog).toContainText('선택한 1개')
    await dialog.getByRole('button',{name:'취소',exact:true}).tap()
    await button('선택 취소').tap()
    await expect(button('계정 선택')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('검색 조건을 지워도 선택 모드와 검색창 초점을 유지한다',async ({page}) => {
  const table = await accounts(page)
  const search = page.getByRole('searchbox',{name:'계정 검색'})
  const reset = page.getByRole('button',{name:'초기화',exact:true})
  await page.getByRole('button',{name:'계정 선택'}).click()
  await search.fill('orbit.001')
  await expect(table.getByRole('checkbox')).toHaveCount(1)
  for (const width of [320,390,768,820,1280,1920]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(async () => {
      const box = await search.evaluate(el => el.getBoundingClientRect())
      const clear = await reset.evaluate(el => el.getBoundingClientRect())
      return box.top === clear.top && box.height === clear.height && box.right <= clear.left && clear.width <= 84
    },{message:`계정 검색 초기화 ${width}`}).toBe(true)
  }
  await reset.press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await expect(table.getByRole('checkbox')).toHaveCount(10)
  await search.fill('없는 계정')
  await expect(page.getByText('조건에 맞는 계정이 없습니다.')).toBeVisible()
  await page.getByRole('button',{name:'선택 취소'}).press('Enter')
  await expect(search).toBeFocused()
})
