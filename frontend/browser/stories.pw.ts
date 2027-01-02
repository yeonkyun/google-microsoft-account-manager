import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function story(page:Page,id:string) {
  await page.goto(`/iframe.html?viewMode=story&id=orbit-${id}`)
  await expect(page.locator('#storybook-root')).toBeVisible()
}

async function checkLayout(page:Page) {
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth - root.clientWidth
  })).toBeLessThanOrEqual(1)
  const {violations} = await new AxeBuilder({page}).include('#storybook-root').analyze()
  expect(violations.map(v => [v.id,v.nodes.map(n => n.target)])).toEqual([])
}

test('도움말은 키보드와 마우스, 터치로 열고 닫을 수 있다',async ({page,browser,baseURL,browserName}) => {
  const help = (p:Page) => p.getByRole('button',{name:'상품별 배정 후보 도움말'})
  await story(page,'help--default')
  const tip = page.getByRole('tooltip')
  await expect(help(page)).toHaveAccessibleDescription('같은 자리가 여러 상품에 포함될 수 있습니다.')
  await expect(tip).toBeHidden()
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  await expect(help(page)).toBeFocused()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
  await expect(help(page)).toBeFocused()
  await help(page).hover()
  await expect(tip).toBeVisible()
  await tip.hover()
  await expect(tip).toBeVisible()
  await page.mouse.move(0,0)
  await expect(tip).toBeHidden()
  const context = await browser.newContext({baseURL,hasTouch:true,viewport:{width:320,height:720}})
  try {
    const touch = await context.newPage()
    await story(touch,'dashboard--default')
    const message = touch.getByRole('tooltip')
    await help(touch).tap()
    await expect(message).toHaveText('같은 자리가 여러 상품에 포함될 수 있습니다.')
    await expect(message).toBeInViewport({ratio:1})
    await help(touch).tap()
    await expect(message).toBeHidden()
    await help(touch).tap()
    await touch.getByRole('heading',{name:'상품별 배정 후보'}).tap()
    await expect(message).toBeHidden()
  } finally {
    await context.close()
  }
})

test('창 안에서는 Escape로 도움말만 먼저 닫는다',async ({page}) => {
  await story(page,'settings--channels')
  await page.getByRole('button',{name:'채널 추가'}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:'입력 항목 도움말'}).click()
  await expect(dialog.getByRole('tooltip')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('tooltip')).toBeHidden()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('버튼 크기는 PC 미리보기 폭에 영향받지 않고 터치 기기에서만 커진다',async ({page,browser,baseURL}) => {
  const heights = (p:Page) => p.getByRole('button',{name:'구매자 등록'})
    .evaluateAll(items => items.map(el => el.getBoundingClientRect().height))
  await story(page,'button--sizes')
  for (const width of [1920,1140,320]) {
    await page.setViewportSize({width,height:945})
    await expect.poll(() => heights(page)).toEqual([32,40,48])
  }
  await checkLayout(page)
  const context = await browser.newContext({baseURL,hasTouch:true,viewport:{width:320,height:720}})
  try {
    const touch = await context.newPage()
    await story(touch,'button--sizes')
    await expect.poll(() => heights(touch)).toEqual([44,44,48])
    await checkLayout(touch)
  } finally {
    await context.close()
  }
})

test('접속 상태를 기다리는 동안 로그인 카드 위치가 유지되고 업무 링크를 노출하지 않는다',async ({page}) => {
  for (const width of [320,390,820,1920]) {
    await page.setViewportSize({width,height:width === 820 ? 1180 : 945})
    await story(page,'session--login-loading')
    await expect(page.getByText(/로그인 상태를 확인/)).toBeAttached()
    const card = page.locator('main > div').first()
    const bounds = () => card.evaluate(async el => {
      await document.fonts.ready
      const {x,y,width,height} = el.getBoundingClientRect()
      return {x,y,width,height}
    })
    const waiting = await bounds()
    await expect(card.locator('input,button')).toHaveCount(0)
    await story(page,'session--login')
    await expect(page.getByRole('heading',{name:'운영자 로그인'})).toBeVisible()
    expect(await bounds()).toEqual(waiting)
    await story(page,'session--platform-loading')
    await expect(page.getByText(/플랫폼을 불러오는 중/)).toBeAttached()
    await expect(page.locator('#storybook-root a, #storybook-root button')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('프로필 탭은 키보드로 이동하고 위치 선택 중 화면 크기가 바뀌어도 현재 목록을 유지한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'accounts--profiles')
  const tabs = page.getByRole('tablist',{name:'프로필 구분'})
  const all = tabs.getByRole('tab',{name:/전체/})
  const local = tabs.getByRole('tab',{name:/로컬/})
  const server = tabs.getByRole('tab',{name:/서버/})
  const panel = page.getByRole('tabpanel')
  await expect(all).toHaveAttribute('aria-selected','true')
  await all.press('ArrowLeft')
  await expect(local).toBeFocused()
  await expect(panel.getByRole('button',{name:/로컬 01/})).toBeVisible()
  await expect(panel.getByRole('button',{name:/서버 01/})).toHaveCount(0)
  await local.press('Home')
  await all.press('ArrowRight')
  await expect(server).toBeFocused()
  await expect(panel.getByRole('button',{name:/로컬 01/})).toHaveCount(0)
  await server.press('End')
  await expect(local).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('button',{name:'순서 편집'})).toHaveCount(0)
  await page.getByRole('button',{name:/orbit.001.*순서 이동/}).click()
  await page.setViewportSize({width:320,height:760})
  const choice = panel.getByRole('combobox',{name:'프로필 선택'})
  await expect(choice).toHaveValue('local')
  await expect(page.getByRole('dialog').getByLabel('배치 위치')).toHaveValue('0')
  await page.keyboard.press('Escape')
  await expect(choice).toBeEnabled()
  await page.getByRole('button',{name:'프로필 추가'}).click()
  await expect(page.getByRole('dialog').getByLabel('구분')).toHaveValue('local')
  await page.keyboard.press('Escape')
  await expect(server).toBeEnabled()
  await checkLayout(page)
})

test('목록의 머리글과 데이터 정렬이 일치하고 화면 폭에 따라 같은 높이를 쓴다',async ({page}) => {
  for (const id of ['accounts--list','accounts--profiles','buyers--list','dashboard--default','groups--list','buyers--quote','plans--catalog','plans--subscriptions','cash--overview']) {
    await page.setViewportSize({width:1440,height:945})
    await story(page,id)
    const table = page.locator('main table').first()
    const rows = table.locator('tbody tr')
    await expect(rows.first()).toBeVisible()
    if (id === 'dashboard--default') {
      await expect(table.getByRole('columnheader')).toHaveText(['구매자','연락 채널','요금제','만료일','1개월 연장료'])
      await expect(rows.first()).toContainText('4,800원')
      await expect(rows.last()).toContainText('확인 필요')
    }
    await expect.poll(() => table.evaluate(t => {
      const headings = Array.from(t.querySelectorAll('thead th'))
      const cells = Array.from(t.querySelectorAll('tbody tr:first-child > td'))
      return cells.length === headings.length && cells.every((cell,i) => {
        const head = headings[i]
        if (/상태|순서|배정|입금|가입|공유 확인/.test(head.textContent) && getComputedStyle(head).textAlign !== 'left') return false
        return getComputedStyle(cell).textAlign === getComputedStyle(head).textAlign &&
          Math.abs(head.getBoundingClientRect().x-cell.getBoundingClientRect().x)<1
      })
    }),{message:id}).toBe(true)
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:844})
      await expect.poll(() => rows.evaluateAll(elements => [...new Set(elements.map(el => el.getBoundingClientRect().height))]),{message:`${id} ${width}`})
        .toEqual([width===390 ? 84:52])
    }
  }
})

test('나란히 놓인 프로필 패널은 계정 10행에 맞추고 낮은 창에서 목록만 스크롤한다',async ({page}) => {
  await page.setViewportSize({width:1440,height:958})
  await story(page,'accounts--profiles')
  const profiles = page.getByRole('tabpanel')
  const table = page.getByRole('table')
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(10)
  await page.evaluate(() => document.fonts.ready)
  await page.setViewportSize({width:1280,height:945})
  const orderOffsets = await table.locator('thead th:first-child, tbody button + span').evaluateAll(elements =>
    elements.map(element => {
      const text = document.createRange()
      text.selectNodeContents(element)
      return text.getBoundingClientRect().x
    }))
  expect(orderOffsets).toHaveLength(11)
  expect(Math.max(...orderOffsets)-Math.min(...orderOffsets)).toBeLessThan(1)
  const plans = await rows.nth(2).locator('td').nth(2).innerText()
  expect(await rows.nth(2).getByRole('link').getAttribute('title')).toContain(plans)
  const grip = page.getByRole('button',{name:/orbit.001.*순서 이동/})
  await grip.press('ArrowDown')
  await expect(page.getByText('순서 저장됨')).toBeVisible()
  await expect(rows.nth(1)).toContainText('orbit.001')
  await expect(grip).toBeFocused()
  await grip.press('Home')
  await expect(rows.first()).toContainText('orbit.001')
  await expect(grip).toHaveAttribute('aria-disabled','false')
  await expect.poll(() => table.evaluate(el => el.scrollHeight-el.clientHeight)).toBe(0)
  for (const [width,height] of [[1440,958],[1920,1080],[1920,945],[1366,768],[1280,633]]) {
    await page.setViewportSize({width,height})
    await expect.poll(() => table.evaluate(el => {
      const panel = document.querySelector('[role="tabpanel"]')?.parentElement?.getBoundingClientRect()
      const bounds = el.parentElement?.getBoundingClientRect()
      return !!panel && !!bounds && panel.top === bounds.top && panel.bottom === bounds.bottom
        && bounds.bottom <= innerHeight && (innerHeight < 900 ? el.scrollHeight > el.clientHeight
          : Math.abs(el.getBoundingClientRect().bottom - bounds.bottom) < 1 && el.scrollHeight === el.clientHeight)
    }),{message:`프로필 ${width}×${height}`}).toBe(true)
  }
  const tail = profiles.getByRole('button').last()
  await tail.focus()
  await expect(tail).toBeInViewport({ratio:1})
  await expect(page.getByRole('tablist')).toBeInViewport({ratio:1})
  const last = rows.last().getByRole('link')
  await last.focus()
  await expect(last).toBeInViewport({ratio:1})
  await expect(table.locator('thead')).toBeInViewport({ratio:1})
  await tail.click()
  await page.getByRole('tab',{name:/로컬/}).click()
  await page.getByRole('tab',{name:/전체/}).click()
  await expect(tail).toHaveAttribute('aria-pressed','true')
  await expect(tail).toBeInViewport({ratio:1})
  const bottom = (el:Element) => el.getBoundingClientRect().bottom
  const before = await table.locator('..').evaluate(bottom)
  await page.getByRole('tab',{name:/로컬/}).click()
  await expect(rows).toHaveCount(1)
  expect(await table.locator('..').evaluate(bottom)).toBe(before)
  expect(await profiles.locator('..').evaluate(bottom)).toBe(before)
})

test('모바일에서 취소는 손가락으로 누르기 충분하고 저장과 같은 행에 있다',async ({page}) => {
  for (const id of ['buyers--enroll','plans--editor']) {
    await story(page,id)
    const cancel = page.getByRole('link',{name:'취소'})
    await expect(cancel).toBeVisible()
    for(const width of [320,390,820,1920]) {
      await page.setViewportSize({width,height:844})
      await page.evaluate(() => document.fonts.ready)
      const box = await cancel.evaluate(el => el.getBoundingClientRect())
      expect(box.width).toBeGreaterThanOrEqual(80)
      expect(box.height).toBeGreaterThanOrEqual(width<1280?44:40)
      if(id === 'plans--editor') {
        const save = await page.getByRole('button',{name:/구독 저장|변경 저장/}).evaluate(el => el.getBoundingClientRect())
        expect(save.y).toBe(box.y)
      }
    }
  }
})

test('플랫폼 이름을 수정할 때 취소와 저장을 같은 줄에 놓고 취소 시 입력을 비운다',async ({page}) => {
  await story(page,'settings--platforms')
  await page.getByRole('button',{name:'Google 수정'}).click()
  const cancel = page.getByRole('button',{name:'취소',exact:true})
  const actions = page.getByRole('button',{name:/^(취소|변경 저장)$/})
  await expect(actions).toHaveText(['취소','변경 저장'])
  await page.getByRole('button',{name:'플랫폼 이름 도움말'}).click()
  await expect(page.getByRole('tooltip')).toHaveText('이름을 바꿔도 연결된 계정과 구독은 유지됩니다.')
  await page.keyboard.press('Escape')
  for (const width of [320,390,820,1920]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(() => actions.evaluateAll(([cancel,save]) => {
      const a = cancel.getBoundingClientRect(), b = save.getBoundingClientRect()
      return a.top === b.top && a.right < b.left && a.width >= 80
    })).toBe(true)
  }
  await cancel.click()
  await expect(page.getByRole('textbox',{name:/플랫폼 이름/})).toHaveValue('')
  await expect(page.getByRole('button',{name:'플랫폼 추가'})).toBeVisible()
})

test('오늘 할 일 카드에서는 확인할 내용을 끝까지 읽고 넓은 표에서는 한 줄로 본다',async ({page}) => {
  await story(page,'buyers--tasks')
  const table = page.getByRole('table',{name:'오늘 할 일'})
  for (const width of [390,320,360,1920]) {
    await page.setViewportSize({width,height:844})
    const details = table.locator(width===1920 ? 'tbody td:nth-child(3) > div' : 'tbody td:nth-last-child(2) small')
    await expect(details.first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect.poll(() => details.evaluateAll((els,wide) => els.every(el =>
      wide ? getComputedStyle(el).whiteSpace === 'nowrap' && el.clientHeight <= 24 : el.scrollWidth <= el.clientWidth + 1
    ),width === 1920)).toBe(true)
  }
})

test('알림 수정과 추가는 같은 크기와 터치 영역을 사용한다',async ({page}) => {
  await story(page,'plans--reminders')
  const edit = page.getByRole('button',{name:'만료 알림 수정',exact:true})
  const add = page.getByRole('button',{name:'알림 추가',exact:true})
  await expect(edit).toBeEnabled()
  for (const width of [1920,820,390,320]) {
    await page.setViewportSize({width,height:844})
    const expected = width < 1280 ? 44:40
    await expect.poll(async () => Promise.all([edit,add].map(button => button.evaluate(el => {
      const {width,height} = el.getBoundingClientRect()
      return [width,height]
    })))).toEqual([[88,expected],[88,expected]])
  }
})

test('연장 안내문 변수는 좁은 화면에서도 잘리지 않고 커서 위치에 삽입된다',async ({page}) => {
  await story(page,'settings--renewal')
  const variables = page.getByRole('group',{name:'안내문 변수'}).getByRole('button')
  await expect(variables).toHaveCount(8)
  for (const width of [320,390,520,820,1100,1280,1920]) {
    await page.setViewportSize({width,height:844})
    const columns = await variables.evaluateAll(buttons => {
      if (buttons.some(b => b.scrollWidth > b.clientWidth+1)) return 0
      return new Set(buttons.map(b => b.getBoundingClientRect().x)).size
    })
    expect(columns).toBe(width < 520 ? 2:4)
  }
  const text = page.getByRole('textbox',{name:'안내문 내용'})
  await text.fill('안녕하세요. ')
  await page.getByRole('button',{name:'{$구매자님}',exact:true}).click()
  await expect(text).toHaveValue('안녕하세요. {$구매자님}')
})

test('설정은 탭을 옮겨도 같은 위치에서 돌아올 수 있다',async ({page}) => {
  await story(page,'settings--platforms')
  const tabs = page.getByRole('navigation',{name:'설정',exact:true})
  for (const width of [320,390,820,1920]) {
    await page.setViewportSize({width,height:844})
    await expect(tabs).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const position = () => tabs.evaluate(el => { const {x,y,width} = el.getBoundingClientRect(); return [x,y+scrollY,width] })
    const start = await position()
    for (const name of ['연락 채널','알림','연장 안내문','열람 기록','플랫폼']) {
      await tabs.getByRole('link',{name,exact:true}).click()
      await expect(tabs.locator('a[aria-current=page]')).toHaveText(name)
      await expect.poll(position).toEqual(start)
    }
  }
})

test('계정과 구매자 목록 모두 표 안에서 페이지를 이동한다',async ({page}) => {
  for (const id of ['accounts--list','buyers--list']) {
    await story(page,id)
    const table = page.getByRole('table').first().locator('..')
    await expect(table.getByText(/개 중 [0-9]+–[0-9]+개/)).toBeVisible()
  }
})

test('모바일 목록에서 검색은 한 줄을 쓰고 필터와 월 선택은 좌우 여백을 맞춘다',async ({page}) => {
  for (const id of ['groups--list','plans--subscriptions','plans--catalog','buyers--tasks','cash--overview']) {
    await story(page,id)
    const table = page.getByRole('table').first()
    await expect(table).toBeVisible()
    const panel = table.locator('..')
    for (const width of [320,360,390,430]) {
      await page.setViewportSize({width,height:844})
      await expect.poll(() => panel.evaluate(el => {
        const fields = Array.from(el.querySelectorAll(':scope > div [data-field], :scope > div:has([data-field]) button'))
        const span = el.clientWidth-32
        return fields.length > 0 && fields.every(field => {
          const w = field.getBoundingClientRect().width
          return Math.abs(w-span) < 1 || (!field.querySelector('input[type=search]') && Math.abs(w*2+8-span)<1)
        })
      }),{message:`${id} ${width}`}).toBe(true)
      if(id==='cash--overview' || id==='plans--subscriptions') {
        const adjacent = id==='cash--overview' ? page.getByRole('combobox',{name:'거래 구분'}) : page.getByRole('link',{name:'구독 추가',exact:true})
        const exportButton = page.getByRole('button',{name:'내보내기',exact:true})
        const y = await adjacent.evaluate(el => el.getBoundingClientRect().top)
        await expect.poll(() => exportButton.evaluate(el => el.getBoundingClientRect().top)).toBe(y)
      }
      if(id==='cash--overview') {
        const select = page.getByRole('combobox',{name:'정산 월'})
        const record = page.getByRole('link',{name:'구독비 기록'})
        await expect.poll(async () => {
          const a = await select.evaluate(el => el.getBoundingClientRect())
          const b = await record.evaluate(el => el.getBoundingClientRect())
          return a.top === b.top && Math.abs(b.right-width+16)<1
        }).toBe(true)
      }
    }
  }
})

test('대시보드 미리보기 행이 채워져도 할 일과 입출금 패널이 밀리지 않는다',async ({page}) => {
  for (const [width,height] of [[1920,945],[820,1180],[390,844]]) {
    await page.setViewportSize({width,height})
    const bounds = async (variant:string) => {
      await story(page,`dashboard--${variant}`)
      const tasks = page.getByRole('table',{name:'오늘 할 일'})
      await expect(tasks.locator('tbody tr').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      return [await tasks.locator('..').boundingBox(),await page.getByRole('region',{name:'이번 달 입출금'}).boundingBox()]
    }
    expect(await bounds('default')).toEqual(await bounds('loading'))
  }
})

test('대시보드에서 할 일은 한 줄로 표시하고 설명과 두 열의 하단을 유지한다',async ({page}) => {
  await story(page,'dashboard--default')
  const tasks = page.getByRole('table',{name:'오늘 할 일'})
  const supply = page.locator('section').filter({has:page.getByRole('heading',{name:'상품별 배정 후보'})}).last()
  const ledger = page.getByRole('region',{name:'이번 달 입출금'})
  const row = tasks.locator('tbody tr').filter({hasText:'orbit.003@'})
  await expect(row).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440,1280,1536,1680,1920,820,768]) {
    await page.setViewportSize({width,height:width === 1920 ? 945 : 958})
    await expect.poll(async () => {
      const fits = await row.locator('strong').evaluate(a => a.scrollWidth <= a.clientWidth + 1)
      const lines = await tasks.locator('tbody strong').evaluateAll((nodes,count) =>
        nodes.length === count && nodes.every(el => el.scrollWidth <= el.clientWidth + 1 && el.clientHeight <= 24
          && (el.closest('[data-condensed]') || !el.nextElementSibling)),width >= 1280 ? 6 : 5)
      const edges = (el:Element) => el.getBoundingClientRect()
      const left = await (width >= 1280 ? supply : tasks.locator('..')).evaluate(edges)
      const right = await ledger.evaluate(edges)
      return {fits,lines,aligned:Math.abs(left.top-right.top) < 1 && Math.abs(left.bottom-right.bottom) < 1
        && (width !== 1920 || right.bottom <= 945)}
    },{message:`대시보드 ${width}px`}).toEqual({fits:true,lines:true,aligned:true})
  }
})

test('PC에서 만료 기간을 바꾸면 할 일 행 높이를 유지하고 표시 건수만 조절한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'dashboard--default')
  const expiry = page.getByRole('table',{name:'만료 예정 구매자'})
  const tasks = page.getByRole('table',{name:'오늘 할 일'})
  const chart = page.getByRole('figure',{name:'기간별 만료 구독 수'})
  const peak = chart.locator('button[data-peak]').first()
  const single = chart.getByRole('button',{name:/^1건/}).first()
  const check = async (count:number) => {
    await expect(expiry.locator('tbody tr')).toHaveCount(count)
    await expect(tasks.locator('tbody tr')).toHaveCount(count+2)
    for (const table of [expiry,tasks]) {
      expect(await table.locator('tbody tr').evaluateAll(rows => rows.every(row => row.getBoundingClientRect().height === 52))).toBe(true)
    }
    const bottom = (element:Element) => element.getBoundingClientRect().bottom
    expect(await tasks.locator('tbody').evaluate(bottom)).toBeCloseTo(await expiry.locator('tbody').evaluate(bottom))
  }
  await check(4)
  await peak.click()
  await check(5)
  await page.setViewportSize({width:1280,height:1050})
  await check(5)
  await single.click()
  await check(1)
  await single.click()
  await check(4)
  await tasks.locator('..').getByRole('link',{name:/전체 보기/}).click()
  await expect(tasks.locator('tbody tr')).toHaveCount(10)
})

test('할 일 행에서는 이메일 대신 행 전체를 강조하고 날짜 뒤에 이동 표시를 둔다',async ({page}) => {
  for (const name of ['dashboard--default','buyers--tasks']) {
    await page.setViewportSize({width:1440,height:958})
    await story(page,name)
    const tasks = page.getByRole('table',{name:'오늘 할 일'})
    const row = tasks.locator('tbody tr').filter({hasText:'orbit.003@'}).filter({has:page.getByRole('link',{name:/계정 상태 확인/})})
    await expect(row.getByRole('link')).toHaveAttribute('title',/계정 상태 확인/)
    const text = row.locator('strong')
    await expect(text).toBeVisible()
    const color = await row.evaluate(el => getComputedStyle(el).color)
    const background = await row.evaluate(el => getComputedStyle(el).backgroundColor)
    const bounds = await text.evaluate(el => el.getBoundingClientRect())
    await page.mouse.move(bounds.x + bounds.width/2,bounds.y + bounds.height/2)
    await expect(text).toHaveCSS('color',color)
    await expect(text).toHaveCSS('text-decoration-line','none')
    await expect(row).not.toHaveCSS('background-color',background)
    for (const width of [1440,390,320]) {
      await page.setViewportSize({width,height:844})
      const dated = tasks.locator('tbody tr').filter({hasText:'지우'}).first()
      await expect.poll(() => dated.evaluate(tr => {
        const date = tr.querySelector('time')?.getBoundingClientRect()
        const arrow = tr.querySelector('img[alt=""]')?.getBoundingClientRect()
        return !!date && !!arrow && date.right < arrow.left && arrow.right <= tr.getBoundingClientRect().right
      })).toBe(true)
    }
  }
})

test('긴 알림 이름이 좁은 할 일 행의 이메일과 날짜를 밀어내지 않는다',async ({page}) => {
  await story(page,'plans--reminders')
  await page.getByRole('button',{name:'무료 체험 종료 수정'}).click()
  const dialog = page.getByRole('dialog')
  const name = '체험종료'.repeat(16)
  await dialog.getByLabel('알림 이름').fill(name)
  await dialog.getByRole('button',{name:'저장'}).click()
  await expect(dialog).toHaveCount(0)
  await page.locator('a[href="/"]:visible').first().click()
  await page.locator('main a[href="/tasks?show=all"]').click()
  const row = page.getByRole('table',{name:'오늘 할 일'}).locator('tbody tr').filter({hasText:name}).first()
  await expect(row).toBeVisible()
  for (const width of [390,320]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(() => row.evaluate(el => {
      const target = el.querySelector('td:first-child')?.getBoundingClientRect()
      const date = el.querySelector('time')?.getBoundingClientRect()
      const badge = el.querySelector('[data-tone]')?.getBoundingClientRect()
      return !!target && !!date && !!badge && target.width >= 128 && target.right <= Math.min(date.left,badge.left)
        && el.clientHeight <= 96
    })).toBe(true)
  }
})

test('오늘 할 일은 한 가지 링크로 행의 빈 곳과 키보드에서 모두 연다',async ({page}) => {
  for(const [id,width] of [['buyers--tasks',1920],['buyers--tasks',390],['dashboard--default',390]] as const) {
    await page.setViewportSize({width,height:844})
    await story(page,id)
    const table = page.getByRole('table',{name:'오늘 할 일'})
    const row = table.locator('tbody tr').filter({hasText:'지우'}).first()
    await expect(row).toBeVisible()
    await expect(table.getByRole('columnheader',{name:'동작'})).toHaveCount(0)
    const link = row.getByRole('link')
    await expect(link).toHaveCount(1)
    await expect(link).toHaveAttribute('href',/^\/buyers\//)
    if(width === 1920) await link.press('Enter')
    else {
      await row.scrollIntoViewIfNeeded()
      const box = await row.evaluate(el => el.getBoundingClientRect())
      await page.mouse.click(box.right - 7,box.top + 10)
    }
    await expect(page.getByRole('heading',{level:1,name:/지우/})).toBeVisible()
  }
})

test('독립 목록의 이동 경로와 제목은 표 패널 위에 놓고 경로의 왼쪽을 맞춘다',async ({page}) => {
  for (const id of ['accounts--list','buyers--list','accounts--archive','plans--catalog','buyers--tasks','buyers--expiring','accounts--loading','buyers--list-loading','plans--catalog-loading','buyers--expiring-loading']) {
    await story(page,id)
    const main = page.getByRole('main')
    const trail = main.getByRole('navigation',{name:'이동 경로'})
    const title = trail.getByRole('heading',{level:1})
    await expect(title).toBeVisible()
    await expect(main.locator('header:has(h1) p')).toHaveCount(0)
    const table = main.getByRole('table',{name:await title.innerText(),exact:true})
    await expect(table.locator('..').locator(':scope > p')).toBeVisible()
    await expect(table).toBeVisible()
    for (const width of [1920,1280,820,390,320]) {
      await page.setViewportSize({width,height:844})
      await expect.poll(async () => {
        const panel = await table.locator('..').evaluate(el => el.getBoundingClientRect())
        const heading = await title.evaluate(el => el.getBoundingClientRect())
        const lineHeight = await title.evaluate(el => parseFloat(getComputedStyle(el).lineHeight))
        const origin = await trail.evaluate(el=>el.getBoundingClientRect())
        return origin.left === panel.left && heading.bottom < panel.top && heading.height <= lineHeight + 1
      },{message:`${id} ${width}`}).toBe(true)
      if (id === 'plans--catalog' && width < 768) {
        const action = await main.getByRole('link',{name:'요금제 등록'}).evaluate(el => el.getBoundingClientRect())
        const label = await title.evaluate(el => el.getBoundingClientRect())
        expect(action.left).toBeGreaterThan(label.right)
        expect(action.top).toBeLessThan(label.bottom)
      }
    }
  }
})

test('관리 목록은 검색과 목록 도구가 같은 작업 영역에서 폭을 나눠 쓴다',async ({page}) => {
  for(const [id,name] of [['buyers--list','구매자'],['accounts--list','계정']]) {
    await story(page,id)
    const search = page.getByRole('searchbox',{name:`${name} 검색`,exact:true})
    const action = name === '계정' ? page.getByRole('button',{name:'내보내기'})
      : page.getByRole('main').getByRole('link',{name:'구매자 등록'})
    await expect(action).toBeVisible()
    for(const width of [1920,1440,1280,820,767,430,390,360,320]) {
      await page.setViewportSize({width,height:844})
      await expect.poll(async () => {
        const box = await search.evaluate(el => el.getBoundingClientRect())
        const end = await action.evaluate(el => el.getBoundingClientRect())
        const panel = await page.getByRole('table',{name:`${name} 관리`}).locator('..').evaluate(el => el.getBoundingClientRect())
        return box.x === panel.x + (width >= 1280 ? 20:16) && (width >= 1440 ? box.y === end.y : box.y <= end.y) &&
          (width >= 768 || Math.abs(box.right-end.right) < 1)
      },{message:`${id} ${width}`}).toBe(true)
    }
  }
})

test('모바일 홈과 전체 목록은 같은 할 일에 같은 순서로 대상과 날짜를 표시한다',async ({page}) => {
  await page.setViewportSize({width:320,height:740})
  for (const id of ['dashboard--default','buyers--tasks']) {
    await story(page,id)
    const panel = page.getByRole('table',{name:'오늘 할 일'})
    const row = panel.locator('tbody tr').filter({hasText:'지우'}).first()
    await expect(row.getByRole('link')).toBeVisible()
    await expect(row.locator('time')).toBeVisible()
    const target = await row.locator('strong').evaluate(el => el.getBoundingClientRect())
    const date = await row.locator('time').evaluate(el => el.getBoundingClientRect())
    expect(target.right).toBeLessThanOrEqual(date.left)
    if (id==='dashboard--default') {
      const header = page.getByRole('table',{name:'만료 예정 구매자'}).locator('..').locator('header').first()
      await expect(header.getByRole('link')).toBeVisible()
      const heading = await header.getByRole('heading').evaluate(el => el.getBoundingClientRect())
      const all = await header.getByRole('link').evaluate(el => el.getBoundingClientRect())
      expect(heading.right).toBeLessThan(all.left)
    }
  }
})

test('요약 필터 예시에서 긴 금액을 한 줄로 읽을 수 있다',async ({page}) => {
  await story(page,'metricgroup--selectable')
  const group = page.getByRole('region',{name:'금액별 필터'})
  const amounts = group.locator('strong')
  await expect(amounts).toHaveCount(4)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1366,820,390,320]) {
    await page.setViewportSize({width,height:844})
    expect(await amounts.evaluateAll(values => values.every(el =>
      el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)) && el.scrollWidth <= el.clientWidth
    ))).toBe(true)
  }
})

test('운영 요약은 네 화면 모두 한 패널에서 같은 열과 여백을 사용한다',async ({page}) => {
  const pages = [
    ['dashboard--default','운영 현황'],['cash--overview','입출금 요약'],
    ['plans--subscriptions','구독 요약'],['groups--list','가족 그룹 요약'],
  ]
  const baseline = new Map<number,string>()
  for(const [id,name] of pages) {
    await story(page,id)
    const group = page.getByRole('region',{name,exact:true})
    await expect(group).toBeVisible()
    await expect(group).toHaveAttribute('aria-busy','false')
    await expect(group.locator(':scope > *')).toHaveCount(4)
    for(const width of [320,360,390,430,767,768,820,1280,1920]) {
      await page.setViewportSize({width,height:844})
      await page.evaluate(() => document.fonts.ready)
      const result = await group.evaluate(el => {
        const cards = Array.from(el.children).sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        const layout = getComputedStyle(cards[0])
        const cols = new Set(cards.map(c => c.getBoundingClientRect().left)).size
        return {
          cols, gap:getComputedStyle(el).gap, padding:layout.padding,
          overflow:cards.some(c => c.scrollWidth > c.clientWidth+1),
          round:cards.some(c => getComputedStyle(c).borderRadius !== '0px'),
          internalGap:Math.round(cards[1].getBoundingClientRect().left-cards[0].getBoundingClientRect().right),
        }
      })
      expect(result.cols).toBe(width < 768 ? 2 : 4)
      expect(result.internalGap).toBe(1)
      expect(result.gap).toBe('1px')
      expect(result.round || result.overflow).toBe(false)
      if(!baseline.has(width)) baseline.set(width,result.padding)
      expect(result.padding).toBe(baseline.get(width))
    }
  }
})

test('구독과 정산의 요약 선택이 필터에 반영되고 그룹 집계는 읽기 전용이다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--subscriptions')
  const subscriptions = page.getByRole('region',{name:'구독 요약'})
  const shared = subscriptions.getByRole('button',{name:/가족 공유 중/})
  await shared.click()
  await expect(shared).toHaveAttribute('aria-pressed','true')
  await expect(subscriptions.getByRole('button',{name:/전체 구독/})).toHaveAttribute('aria-pressed','false')
  await story(page,'cash--overview')
  const cash = page.getByRole('region',{name:'입출금 요약'})
  await cash.getByRole('button',{name:/송금한 환불/}).click()
  await expect(page.getByRole('combobox',{name:'거래 구분'})).toHaveValue('환불')
  await expect(cash.getByRole('button',{name:/송금한 환불/})).toHaveAttribute('aria-pressed','true')
  await cash.getByRole('button',{name:/기록 기준 입출금 차액/}).click()
  await expect(page.getByRole('combobox',{name:'거래 구분'})).toHaveValue('')
  await story(page,'groups--list')
  const groups = page.getByRole('region',{name:'가족 그룹 요약'})
  await expect(groups).toBeVisible()
  await expect(groups.locator('button,a')).toHaveCount(0)
})

test('구독과 그룹은 모바일에서 상태와 날짜 또는 자리 수를 함께 읽고 행 어디서나 상세를 연다',async ({page}) => {
  for (const [id,table,heading] of [['plans--subscriptions','계정별 구독','구독 수정'],['groups--list','그룹별 자리 현황','그룹 수정']]) {
    await page.setViewportSize({width:1920,height:945})
    await story(page,id)
    const list = page.getByRole('table',{name:table})
    const row = list.locator('tbody tr:not([data-state=loading])').first()
    const link = row.getByRole('link')
    await expect(link).toHaveCount(1)
    await expect(page.getByRole('heading',{name:table})).toHaveCount(0)
    await expect(list.getByRole('columnheader',{name:/^(동작|관리)$/})).toHaveCount(0)
    const href = await link.getAttribute('href')
    const cells = await row.locator('td').allTextContents()
    for(const width of [320,360,390,430,767]) {
      await page.setViewportSize({width,height:844})
      await expect(row.locator('td')).toHaveCount(2)
      await expect(link).toHaveAttribute('href',href || 'missing')
      for(const cell of cells) await expect(row).toContainText(cell)
      expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(112)
    }
    await row.scrollIntoViewIfNeeded()
    const r = await row.evaluate(el => el.getBoundingClientRect())
    await page.mouse.click(r.right-6,r.top+10)
    await expect(page.getByText(heading,{exact:true}).first()).toBeVisible()
  }
})

test('태블릿에서 구독 정렬과 초기화가 검색 줄에서 혼자 떨어지지 않는다',async ({page}) => {
  await story(page,'plans--subscriptions')
  const search = page.getByRole('searchbox',{name:'구독 검색'})
  const sort = page.getByRole('combobox',{name:'정렬'})
  for (const value of ['','example']) {
    await search.fill(value)
    for (const width of [768,820,1024,1280,1920]) {
      await page.setViewportSize({width,height:844})
      const y = await search.evaluate(el => el.getBoundingClientRect().y)
      await expect.poll(() => sort.evaluate(el => el.getBoundingClientRect().y)).toBe(y)
      if (value) {
        const reset = page.getByRole('button',{name:'초기화',exact:true})
        expect(await reset.evaluate(el => el.getBoundingClientRect().y)).toBe(y)
      }
    }
  }
})

test('구독 조건이 있을 때만 초기화가 나타나고 선택을 모두 지운다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--subscriptions')
  const reset = page.getByRole('button',{name:'초기화',exact:true})
  const search = page.getByRole('searchbox',{name:'구독 검색'})
  await expect(search).toBeVisible()
  await expect(reset).toHaveCount(0)
  await page.getByRole('button',{name:/가족 공유 중/}).click()
  await search.fill('orbit.002')
  await page.getByRole('combobox',{name:'정렬'}).selectOption('benefitEnd')
  await reset.click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('combobox',{name:'정렬'})).toHaveValue('nextBill')
  await expect(page.getByRole('button',{name:/전체 구독/})).toHaveAttribute('aria-pressed','true')
  await expect(reset).toHaveCount(0)
})

test('정산에서 거래의 날짜와 대상, 부호가 있는 금액과 상태를 작은 화면에서도 보존한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'cash--overview')
  const row = page.getByRole('table',{name:'거래 내역'}).locator('tbody tr:not([data-state=loading])').first()
  await expect(row.locator('td')).toHaveCount(5)
  const cells = await row.locator('td').allTextContents()
  const search = await page.getByRole('searchbox',{name:'거래 검색'}).evaluate(el => el.getBoundingClientRect().left)
  for (const cell of [page.getByRole('columnheader',{name:'거래일'}),row.locator('td').first()]) {
    const start = await cell.evaluate(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().left
    })
    expect(start).toBeCloseTo(search,0)
  }
  for(const width of [320,390,430]) {
    await page.setViewportSize({width,height:844})
    await expect(row.locator('td')).toHaveCount(2)
    for(const cell of cells) await expect(row).toContainText(cell)
    expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(90)
  }
})

test('업무별 둘러보기의 모든 링크가 빌드에 포함된다',async ({page,request}) => {
  const {entries} = await (await request.get('/index.json')).json()
  await story(page,'overview--workflows')
  await expect(page.getByRole('heading',{name:'업무별 둘러보기'})).toBeVisible()
  const links = await page.locator('main a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href')))
  expect(links).toEqual(expect.arrayContaining([
    './?path=/story/orbit-alert--stack', './?path=/story/orbit-accounts--profiles', './?path=/story/orbit-cash--trend',
    './?path=/story/orbit-overview--design-guide', './?path=/story/orbit-buyers--prepaid', './?path=/story/orbit-buyers--existing-seat',
    './?path=/story/orbit-plans--recorded', './?path=/story/orbit-groups--per-plan', './?path=/story/orbit-dashboard--expiry',
  ]))
  for (const url of links) expect(entries[url?.split('/story/')[1] ?? ''],url ?? '').toBeDefined()
  await checkLayout(page)
})

test('디자인 가이드는 문서의 모든 규칙을 싣고 각 항목에서 실제 예시로 연결한다',async ({page,request}) => {
  const {entries} = await (await request.get('/index.json')).json()
  const lines = (await readFile('DESIGN.md','utf8')).split(/\r?\n/).filter(Boolean)
  const headings = lines.filter(line => line.startsWith('## ')).map(line => line.slice(3))
  const rules = lines.filter(line => line.startsWith('- ')).map(line => line.slice(2))
  expect(lines).toHaveLength(1 + headings.length + rules.length)
  await story(page,'overview--design-guide')
  await expect(page.getByRole('heading',{name:'디자인 가이드'})).toBeVisible()
  await expect(page.locator('main h2')).toHaveText(headings)
  await expect(page.getByRole('listitem')).toHaveText(rules)
  const links = await page.locator('section a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href')))
  expect(links).toHaveLength(headings.length)
  for (const url of links) expect(entries[url?.split('/story/')[1] ?? ''],url ?? '').toBeDefined()
  await page.setViewportSize({width:320,height:720})
  await checkLayout(page)
})

test('도구 모음에서 선택한 다섯 가지 화면 크기를 실제 미리보기에 적용한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:1440})
  await page.goto('/?path=/story/orbit-dashboard--default')
  const preview = page.frameLocator('#storybook-preview-iframe')
  await expect(preview.getByRole('heading',{name:'대시보드'})).toBeVisible()
  await page.getByRole('button',{name:'Hide addon panel'}).click()
  for (const [width,height] of [[1920,945],[1280,800],[820,1180],[390,844],[320,720]]) {
    await page.getByRole('button',{name:'Viewport size'}).click()
    await page.getByText(`${width} × ${height}`).click()
    await expect.poll(() => preview.locator('html').evaluate(() => [innerWidth,innerHeight])).toEqual([width,height])
  }
})

test('구매자 상세 작업은 작은 화면에서 두 개씩 정렬하고 초대 상태와 다음 동작을 분리한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'buyers--paid')
  await page.getByRole('button',{name:'등록 확정'}).click()
  const register = page.getByRole('button',{name:'이메일 등록'})
  await expect(register).toBeEnabled()
  await expect(register).toHaveAttribute('data-variant','primary')
  await expect(page.getByRole('button',{name:'이용 연장'})).toHaveAttribute('data-variant','secondary')
  const actions = page.getByRole('link',{name:'추가 신청',exact:true}).locator('..').locator('a,button')
  for (const width of [390,320,428,520,767]) {
    await page.setViewportSize({width,height:844})
    const rects = await actions.evaluateAll(items => items.map(a => a.getBoundingClientRect().toJSON()))
    expect(rects).toHaveLength(4)
    const [a,b,c,d] = rects
    expect(a.y).toBe(b.y)
    expect(c.y).toBe(d.y)
    if (width < 440) {
      expect(c.top).toBeGreaterThan(a.bottom)
      expect([c.x,d.x]).toEqual([a.x,b.x])
    } else expect(a.y).toBe(d.y)
    for (const rect of rects) {
      expect(rect.height).toBeGreaterThanOrEqual(44)
      expect(Math.abs(rect.width-a.width)).toBeLessThan(1)
    }
    const button = await register.evaluate(el => el.getBoundingClientRect().toJSON())
    const status = await page.getByText('발송 전',{exact:true}).first().evaluate(el => el.getBoundingClientRect().bottom)
    expect(button.top).toBeGreaterThan(status)
    expect(button.width).toBeGreaterThanOrEqual(width-66)
    await checkLayout(page)
  }
  await page.setViewportSize({width:820,height:1180})
  await expect.poll(() => actions.evaluateAll(items => items.map(el => el.getBoundingClientRect().height)))
    .toEqual([44,44,44,44])
  await register.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('320px에서 초대 이메일은 복사 버튼과 함께 한 줄에 배치된다',async ({page}) => {
  await page.setViewportSize({width:320,height:720})
  await story(page,'buyers--profile')
  const email = page.getByRole('button',{name:'초대 이메일 복사'}).locator('..').locator('span').first()
  await expect(email).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(await email.evaluate(el => el.clientHeight <= Number.parseFloat(getComputedStyle(el).lineHeight)+1)).toBe(true)
})

test('320px 미만에서도 본문을 끝까지 이동하고 상단 메뉴를 열 수 있다',async ({page}) => {
  await page.setViewportSize({width:280,height:640})
  await story(page,'accounts--detail')
  const save = page.getByRole('link',{name:'계정 수정'})
  await expect(save).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.evaluate(() => window.scrollTo({left:40}))
  const menu = page.getByRole('link',{name:'전체 메뉴'})
  await expect(menu).toBeInViewport({ratio:1})
  await menu.click()
  await expect(page.getByRole('heading',{name:'전체 메뉴'})).toBeVisible()
})

test('계정 로딩 행이 열 제목에 맞고 카드를 오가며 검색값을 유지한다',async ({page}) => {
  await story(page,'accounts--loading')
  const table = page.getByRole('table',{name:'계정 관리'})
  const search = page.getByRole('searchbox',{name:'계정 검색'})
  await search.fill('회계')
  for (const width of [1920,820,390,320,1280]) {
    await page.setViewportSize({width,height:844})
    await expect(table).toHaveAttribute('aria-busy','true')
    await expect(search).toHaveValue('회계')
    await expect(table.getByRole('row')).toHaveCount(1)
    await expect(table.locator('tbody tr').first()).toBeVisible()
    const row = table.locator('tbody tr').first()
    if (width >= 768) {
      await expect.poll(() => table.evaluate(t => {
        const header = t.querySelectorAll('th')
        return Array.from(t.querySelectorAll('tbody tr:first-child td')).every((c,i) => {
          const h = header[i].getBoundingClientRect()
          const r = c.getBoundingClientRect()
          return h.height > 0 && Math.abs(h.x-r.x)<1 && Math.abs(h.width-r.width)<1
        })
      })).toBe(true)
    } else {
      await expect(row.locator('td')).toHaveCount(2)
    }
    await checkLayout(page)
  }
})

test('사이드바의 하위 메뉴를 들여쓰고 화면에 맞는 빠른 이동을 제공한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'accounts--list')
  const nav = page.getByRole('navigation',{name:'주 메뉴'})
  const group = nav.getByRole('region',{name:'계정 및 구독'})
  await expect(group.getByRole('link',{name:'계정 관리'})).toHaveAttribute('aria-current','page')
  const left = await group.getByText('계정 및 구독').evaluate(el => el.getBoundingClientRect().left)
  const icons = await group.locator('a > :first-child').evaluateAll(els => els.map(el => el.getBoundingClientRect().left))
  expect(new Set(icons).size).toBe(1)
  expect(icons[0] - left).toBe(12)
  await page.setViewportSize({width:1280,height:800})
  await expect(page.getByRole('button',{name:'로그아웃'})).toBeInViewport({ratio:1})

  await page.setViewportSize({width:820,height:1180})
  await expect(nav.getByRole('link')).toHaveText(['홈','할 일','구매자','계정','빈자리','정산','등록'])
  await nav.getByRole('link',{name:'구매자 등록'}).click()
  await expect(nav.locator('[aria-current]')).toHaveText('등록')
  await page.setViewportSize({width:390,height:844})
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  await expect(dock.getByRole('link')).toHaveText(['홈','구매자','등록','계정','정산'])
  await expect(dock.locator('[aria-current]')).toHaveText('등록')
  await page.setViewportSize({width:1920,height:945})
  await expect(nav.locator('[aria-current]')).toHaveText('구매자 관리')
  await expect(page.getByRole('link',{name:'전체 메뉴',exact:true})).toHaveCount(0)
  await page.setViewportSize({width:820,height:1180})
  await expect(page.getByRole('link',{name:'전체 메뉴',exact:true})).toBeVisible()
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('link',{name:'전체 메뉴',exact:true}).click()
  await expect(page.getByRole('main').getByRole('link',{name:'브라우저 프로필'})).toBeVisible()
})

test('PC에서 목록과 두 영역을 같이 보는 화면의 폭을 구분한다',async ({page}) => {
  const sidebar = 221
  for (const [maxWidth,padding,stories] of [
    [1667,16,['dashboard--default','buyers--enroll','accounts--profiles','cash--overview']],
    [1480,20,['accounts--list','accounts--archive','plans--catalog','activity--history']],
  ] as const) {
    for (const id of stories) {
      await story(page,id)
      await expect(page.locator('main h1'),id).toBeVisible()
      for (const width of [1280,1920,2180]) {
        await page.setViewportSize({width,height:945})
        await expect.poll(async () => {
          const [client,actual] = await page.locator('main > :not(nav)').first().evaluate(el =>
            [document.documentElement.clientWidth,el.getBoundingClientRect().width])
          return actual - Math.min(maxWidth,client - sidebar - padding*2)
        },{message:`${id} ${width}px`}).toBe(0)
      }
    }
  }
})

test('데이터를 기다리는 대시보드와 정산 카드가 통계 영역을 늘리지 않는다',async ({page}) => {
  for (const name of ['dashboard','cash']) {
    await story(page,`${name}--loading`)
    const main = page.getByRole('main')
    await expect(main.locator('table[aria-busy=true]').first()).toBeVisible()
    for (const width of [320,390,820,1920]) {
      await page.setViewportSize({width,height:844})
      await checkLayout(page)
      if (name === 'dashboard') {
        const metrics = page.getByRole('region',{name:'운영 현황'})
        if (width < 768) {
          const rows = page.getByRole('table',{name:'오늘 할 일'}).locator('tbody tr')
          await expect(rows).toHaveCount(3)
          expect(await rows.first().evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(62)
        }
        expect(await metrics.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(width<768 ? 300 : 185)
      }
    }
  }
})

test('모바일 대시보드는 할 일 세 건을 하단 메뉴 위에 표시하고 전체 목록으로 연결한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'dashboard--default')
  const tasks = page.getByRole('table',{name:'오늘 할 일'}).locator('tbody tr:visible')
  await expect(tasks).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  const bottom = await tasks.last().evaluate(node => node.getBoundingClientRect().bottom)
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  expect(bottom).toBeLessThanOrEqual(await dock.evaluate(node => node.getBoundingClientRect().top))
  await page.locator('main a[href="/tasks?show=all"]').click()
  await expect(tasks.nth(3)).toBeVisible()
})

test('대시보드 만료 막대는 해당 날짜의 구매자를 모두 보여주고 모바일에서도 선택을 유지한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'dashboard--default')
  const chart = page.getByRole('figure',{name:'기간별 만료 구독 수'})
  const rows = page.getByRole('table',{name:'만료 예정 구매자'}).locator('tbody tr')
  const total = page.getByRole('link',{name:/일 내 만료 예정/})
  const initial = await total.textContent()
  const peak = chart.locator('button[data-peak]').first()
  const count = Number(await peak.locator('strong').innerText())
  expect(count).toBeGreaterThan(0)
  await peak.press('Enter')
  await expect(peak).toHaveAttribute('aria-pressed','true')
  await expect(rows).toHaveCount(count)
  const start = await peak.locator('time').getAttribute('datetime')
  expect(await rows.locator('time').evaluateAll(nodes => nodes.map(n => n.getAttribute('datetime')))).toEqual(Array(count).fill(start))
  expect(await total.textContent()).toBe(initial)
  await page.setViewportSize({width:390,height:844})
  const dates = page.getByRole('combobox',{name:'만료 기간'})
  await expect(dates).toHaveValue(start || '')
  await dates.selectOption('')
  await expect(rows).toHaveCount(4)
  await page.setViewportSize({width:820,height:1180})
  await expect(peak).toHaveAttribute('aria-pressed','false')
  await peak.click()
  await peak.click()
  await expect(rows).toHaveCount(4)
  await checkLayout(page)
})

async function dashboardWithExpiryWindow(page:Page,days:number) {
  await page.setViewportSize({width:1280,height:800})
  await story(page,'dashboard--default')
  await page.locator('a[href="/settings"]:visible').first().click()
  await page.locator('a[href="/settings/reminders"]:visible').first().click()
  await page.getByRole('button',{name:'만료 알림 수정'}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('spinbutton').fill(String(days))
  await dialog.getByRole('button',{name:'저장'}).click()
  await expect(dialog).toHaveCount(0)
  await page.locator('a[href="/"]:visible').first().click()
  return page.getByRole('figure',{name:'기간별 만료 구독 수'}).getByRole('button')
}

test('30일 알림의 구간은 1280px에서 한 줄이고 선택한 구간만 표시한다',async ({page}) => {
  const bars = await dashboardWithExpiryWindow(page,30)
  await expect(bars).toHaveCount(8)
  await page.evaluate(() => document.fonts.ready)
  const dates = await bars.locator('time').evaluateAll(nodes => nodes.map(t => ({
    start:(t as HTMLTimeElement).dateTime,fits:t.clientHeight <= 24 && t.scrollWidth <= (t.parentElement?.clientWidth || 0),
  })))
  expect(dates.every(d => d.fits)).toBe(true)
  await bars.nth(1).click()
  const ends = await page.getByRole('table',{name:'만료 예정 구매자'}).locator('tbody time')
    .evaluateAll(nodes => nodes.map(t => (t as HTMLTimeElement).dateTime))
  expect(ends).toHaveLength(Number(await bars.nth(1).locator('strong').innerText()))
  expect(ends.every(d => d >= dates[1].start && d < dates[2].start)).toBe(true)
})

test('만료가 열 건을 넘으면 표 안에서 마지막 행까지 이동하고 할 일은 열두 건을 표시한다',async ({page}) => {
  const bars = await dashboardWithExpiryWindow(page,90)
  const count = Number(await bars.first().locator('strong').innerText())
  expect(count).toBeGreaterThan(10)
  await bars.first().press('Enter')
  const expiry = page.getByRole('table',{name:'만료 예정 구매자'})
  const tasks = page.getByRole('table',{name:'오늘 할 일'})
  const rows = expiry.locator('tbody tr')
  await expect(rows).toHaveCount(count)
  await expect(tasks.locator('tbody tr')).toHaveCount(12)
  const bottom = (el:Element) => el.getBoundingClientRect().bottom
  expect(await expiry.evaluate(bottom)).toBeCloseTo(await tasks.evaluate(bottom))
  await rows.last().locator('a,button').last().focus()
  await expect(rows.last()).toBeInViewport()
  expect(await expiry.evaluate(el => el.scrollTop > 0 && el.querySelector('thead')?.getBoundingClientRect().top === el.getBoundingClientRect().top)).toBe(true)
})

test('작은 화면에서 계정 상태와 표 상단 링크는 44px 이상이며 가장자리까지 누를 수 있다',async ({page}) => {
  await story(page,'dashboard--default')
  const links = page.getByRole('link',{name:/^(정상 124|인증 필요 3|정지 1|전체 보기|금액 확인)/})
  await expect(links).toHaveCount(6)
  for (const width of [320,390,820]) {
    await page.setViewportSize({width,height:844})
    for (const link of await links.all()) {
      await link.scrollIntoViewIfNeeded()
      await expect.poll(() => link.evaluate(el => {
        const r = el.getBoundingClientRect()
        return r.width >= 44 && r.height >= 44 && [r.left+2,r.right-2].every(x =>
          el.contains(document.elementFromPoint(x,r.top + r.height/2)))
      })).toBe(true)
    }
  }
})

test('대시보드에서 화면 너비를 바꾼 후 인증 필요 계정으로 이동한다',async ({page}) => {
  await story(page,'dashboard--default')
  await expect(page.getByRole('link',{name:/월말까지 결제 예정/})).toBeVisible()
  for (const [width,height] of [[1920,945],[820,1180],[390,844]]) {
    await page.setViewportSize({width,height})
    await checkLayout(page)
  }
  await page.getByRole('link',{name:'인증 필요 3'}).click()
  await expect(page.getByRole('combobox',{name:'상태'})).toHaveValue('verification')
})

test('입출금 내역이 가리면 결제 예정 카드의 보이는 끝에만 스크롤 표시를 둔다',async ({page}) => {
  await page.setViewportSize({width:1280,height:800})
  await story(page,'dashboard--default')
  const panel = page.getByRole('region',{name:'이번 달 입출금'})
  const cue = panel.locator(':scope > span[aria-hidden=true]')
  const last = panel.getByRole('link',{name:/확정 구독비/})
  const bottom = () => cue.evaluate(el=>el.getBoundingClientRect().bottom)
  await expect(cue).toBeInViewport({ratio:1})
  await expect(panel.getByRole('button')).toHaveCount(0)
  await expect.poll(bottom).toBeCloseTo(800,0)
  await cue.hover()
  await page.mouse.wheel(0,350)
  await expect(last).toBeInViewport({ratio:1})
  await expect(cue).toBeHidden()
  await page.evaluate(() => window.scrollTo(0,0))
  await expect(cue).toBeVisible()
  await page.setViewportSize({width:1920,height:1080})
  await expect(last).toBeInViewport({ratio:1})
  await expect(cue).toBeHidden()
  await page.setViewportSize({width:390,height:844})
  await panel.evaluate(el => el.scrollIntoView({block:'end'}))
  await expect.poll(bottom).toBeCloseTo(844-80,0)
  const refund = panel.getByRole('link',{name:/환불 완료/})
  await refund.focus()
  await expect.poll(() => refund.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844-80-32)
  await page.keyboard.press('End')
  await expect(cue).toBeHidden()
  expect(await last.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844-80)
})

test('결제 예정 궤도는 동작 줄이기와 카드에 머무는 동안 멈춘다',async ({page}) => {
  await story(page,'dashboard--default')
  const card = page.getByRole('link',{name:/월말까지 결제 예정/})
  const orbit = card.locator('svg[aria-hidden="true"]')
  await expect(orbit).toBeVisible()
  const motion = () => orbit.evaluate(el => el.getAnimations({subtree:true}).map(a => a.playState))
  expect(await motion()).toEqual([])
  await page.emulateMedia({reducedMotion:'no-preference'})
  await expect.poll(motion).toEqual(['running','running'])
  await card.hover()
  await expect.poll(motion).toEqual(['paused','paused'])
  await page.mouse.move(0,0)
  await expect.poll(motion).toEqual(['running','running'])
  await card.focus()
  await expect.poll(motion).toEqual(['paused','paused'])
  await card.press('Enter')
  await expect(page.getByRole('heading',{name:'월별 정산'})).toBeVisible()
})

test('계정 가져오기에서 중복과 잘못된 주소를 빼고 한 건만 등록한다',async ({page}) => {
  await story(page,'accounts--preview')
  await page.getByRole('button',{name:'1개 등록'}).click()
  await expect(page.getByText('등록 완료',{exact:true}).first()).toBeVisible()
})

test('가로 화면에서 긴 안내문의 마지막 입력이 고정 메뉴 위에 보인다',async ({page}) => {
  await page.setViewportSize({width:740,height:360})
  await story(page,'settings--renewal')
  const field = page.getByRole('textbox',{name:'안내문 내용'})
  await field.fill('안내문 내용\n'.repeat(20))
  await field.press('Enter')
  await page.keyboard.type('Last line')
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  const top = await dock.evaluate(el => el.getBoundingClientRect().top)
  await expect.poll(() => field.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top)
})

test('모바일에서 Tab으로 이동한 계정 메모가 하단 메뉴에 가리지 않는다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'accounts--edit')
  await page.getByLabel('전화번호').focus()
  await page.keyboard.press('Tab')
  const memo = page.getByLabel('메모')
  await expect(memo).toBeFocused()
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  const top = await dock.evaluate(el => el.getBoundingClientRect().top)
  await expect.poll(() => memo.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top)
})

test('관리 계정은 목록이나 검색으로 선택하며 검색어만으로 저장되지 않는다',async ({page}) => {
  await story(page,'plans--account-search')
  const account = page.getByRole('combobox',{name:'관리 계정'})
  const options = page.getByRole('listbox').getByRole('option')
  await expect(page.locator('form label span[aria-hidden=true]').filter({hasText:'*'}).first()).toHaveCSS('color','rgb(189, 54, 70)')
  await account.click()
  await expect(options).toHaveCount(128)
  await account.fill('12')
  await expect(options).toHaveCount(11)
  await account.press('Enter')
  await expect(account).toHaveValue('12')
  await account.press('ArrowDown')
  await account.press('ArrowDown')
  await account.press('Enter')
  await expect(account).toHaveValue('orbit.112@example.invalid')
  await account.fill('미등록')
  await expect(page.getByText('일치하는 계정이 없습니다.')).toBeVisible()
  await account.press('Escape')
  await expect(account).toHaveValue('orbit.112@example.invalid')
  await account.fill('ORBIT.012')
  await expect(options).toHaveCount(1)
  await options.first().click()
  await expect(account).toHaveValue('orbit.012@example.invalid')
  await account.fill('미등록')
  await page.getByRole('button',{name:'구독 저장'}).click()
  await expect(account).toHaveValue('')
  await expect(account).toBeFocused()
})

test('그룹 추가에서 검색을 취소하면 연결할 구독이 유지되고 새 검색은 처음부터 보인다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'groups--list')
  await page.getByRole('button',{name:'그룹 추가'}).click()
  const dialog = page.getByRole('dialog')
  const owner = dialog.getByRole('combobox',{name:'관리 계정'})
  await owner.fill('001')
  await owner.press('Enter')
  const sub = dialog.getByRole('checkbox').first()
  await sub.check()
  await owner.fill('098')
  await owner.press('Escape')
  await expect(sub).toBeChecked()
  await owner.fill('098')
  await owner.press('Enter')
  await owner.click()
  await owner.fill('00')
  await expect(dialog.getByRole('option').first()).toBeInViewport({ratio:1})
})

test('모바일 구독 시작일을 하단 메뉴 위로 스크롤한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--add-subscription')
  await page.getByLabel(/실제 구독료/).focus()
  await page.keyboard.press('Tab')
  const start = page.getByLabel(/구독 시작일/)
  await expect(start).toBeFocused()
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  const top = await dock.evaluate(el => el.getBoundingClientRect().top)
  await expect.poll(() => start.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top)
})

test('모바일 만료 목록에서 구매자 링크와 연장 대화상자를 구분한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'buyers--expiring')
  const row = page.getByRole('table',{name:'만료 예정 구매자'}).locator('tbody tr:has(button)').first()
  const buyer = row.getByRole('link')
  await expect(buyer).toBeVisible()
  const href = await buyer.getAttribute('href')
  const info = await row.locator('td').allTextContents()
  for(const width of [320,390,430,767]) {
    await page.setViewportSize({width,height:844})
    await expect(row.locator('td')).toHaveCount(2)
    await expect(buyer).toHaveAttribute('href',href || 'missing')
    for(const index of [1,2,3,5]) await expect(row).toContainText(info[index])
    await expect(row.locator('td:last-child small time')).toHaveText(`${info[4]}까지`)
    expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(120)
  }
  const blocked = page.getByRole('table',{name:'만료 예정 구매자'}).locator('tbody tr').filter({hasText:'연장 조건 확인 필요'}).first()
  await expect(blocked.getByRole('link')).toHaveCount(1)
  await row.getByRole('button',{name:/연장/}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('프로필 손잡이를 끌어 놓으면 자동 저장하고 Escape로 취소하면 기존 배치를 유지한다',async ({page}) => {
  await page.setViewportSize({width:1440,height:945})
  await story(page,'accounts--profiles')
  const rows = page.getByRole('table').locator('tbody tr')
  const grip = page.getByRole('button',{name:/orbit.001.*순서 이동/})
  await expect(grip).toBeVisible()
  const point = await grip.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return {x:rect.left+12,y:rect.top+22}
  })
  for (const cancel of [true,false]) {
    await page.mouse.move(point.x,point.y)
    await page.mouse.down()
    await page.mouse.move(point.x,point.y+156,{steps:6})
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(rows.nth(cancel ? 0:3)).toContainText('orbit.001')
    await expect(page.getByText('순서 저장됨')).toHaveCount(cancel ? 0:1)
  }
  await page.getByRole('tab',{name:/로컬/}).click()
  await page.getByRole('tab',{name:/서버/}).click()
  await expect(rows.nth(3)).toContainText('orbit.001')
})

test('작은 화면에서 손잡이로 위치를 고르고 계정과 구독을 유지한 채 상세를 연다',async ({page}) => {
  await page.setViewportSize({width:320,height:760})
  await story(page,'accounts--profiles')
  const row = page.locator('main tbody tr').filter({hasText:'orbit.001'})
  await expect(row.locator('td')).toHaveCount(2)
  await expect(row).toContainText('1번')
  await expect(row).toContainText('Google AI Pro 5TB')
  const grip = row.getByRole('button',{name:/순서 이동/})
  expect(await grip.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  await grip.click()
  await page.getByLabel('배치 위치').selectOption('1')
  await page.getByRole('button',{name:'이동',exact:true}).click()
  await expect(page.getByText('순서 저장됨')).toBeVisible()
  await expect(row).toContainText('2번')
  await row.getByRole('link').click()
  await expect(page.getByRole('link',{name:'계정 수정'})).toBeVisible()
})

test('모바일 구독 상세는 결제 정보 안에서 월 이용료와 비용 버튼의 자리를 유지한다',async ({page}) => {
  const positions = []
  for (const id of ['plans--schedules-loading','plans--benefit']) {
    await page.setViewportSize({width:320,height:760})
    await story(page,id)
    const record = page.getByText('구독비 기록',{exact:true})
    if (id==='plans--schedules-loading') await expect(record).toBeDisabled()
    else await expect(record).toBeEnabled()
    const label = page.getByText('구매자 월 이용료',{exact:true})
    await expect(label).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const panel = await page.getByRole('heading',{name:'결제와 제공 기간'}).boundingBox()
    const button = await record.boundingBox()
    if (!panel || !button) throw Error('결제 정보와 구독비 버튼을 찾지 못했습니다.')
    positions.push([button.x-panel.x,button.y-panel.y])
    expect(await label.evaluate(el => el.clientHeight<=parseFloat(getComputedStyle(el).lineHeight)+1)).toBe(true)
  }
  expect(positions[0]).toEqual(positions[1])
})

test('모바일 요금제는 통화와 두 요금을 보여주고 행 전체에서 수정 화면을 연다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--catalog')
  const table = page.getByRole('table',{name:'요금제',exact:true})
  const row = table.locator('tbody tr').filter({hasText:'Google AI Pro 5TB (JPY)'}).first()
  await expect(row).toBeVisible()
  await expect(row).toContainText('2,900')
  await expect(row).toContainText('4,800원')
  await expect(row).toContainText('학생 혜택 종료')
  await expect(row.getByRole('link')).toHaveCount(1)
  const width = await row.evaluate(el => el.getBoundingClientRect().width)
  await row.click({position:{x:width-12,y:12}})
  await expect(page.getByRole('heading',{name:'요금제 수정'})).toBeVisible()
  await expect(page.getByLabel('공급사 결제 통화')).toHaveValue('JPY')
})

test('좁은 화면에서 구성원과 보관 계정은 각 작업을 구분하고 해당 행의 창을 연다',async ({page}) => {
  for (const [id,name,action,title] of [
    ['groups--shared','구성원과 배정','하늘 관리','하늘 (자리 1)'],
    ['plans--staff','구성원과 초대','서연 수정','서연 구성원 수정'],
    ['accounts--archive','보관함','보관 계정 관리','보관 계정 관리'],
  ]) {
    await page.setViewportSize({width:320,height:844})
    await story(page,id)
    const table = page.getByRole('table',{name,exact:true})
    const row = table.locator('tbody tr:not([data-state=loading])').first()
    await expect(row).toBeVisible()
    await expect(table.getByRole('columnheader',{name:'동작'})).toHaveCount(0)
    if (id==='groups--shared') await expect(row).toContainText('그룹 전체 (구독 2개)')
    if (id==='plans--staff') {
      await expect(row.getByRole('button',{name:'서연 이메일 복사'})).toBeVisible()
      expect(await row.getByText('team1@example.invalid').evaluate(node =>
        node.scrollWidth<=node.clientWidth || getComputedStyle(node).textOverflow==='ellipsis'
      )).toBe(true)
    }
    for (const width of [320,390,430,820]) {
      await page.setViewportSize({width,height:844})
      await expect(row.getByRole('button',{name:action})).toBeVisible()
      await expect.poll(() => row.locator('a,button').evaluateAll(nodes => nodes.length > 0 && nodes.every(el => {
        const r = el.getBoundingClientRect()
        return r.height>=44 && r.width>=44 && r.right<=innerWidth && r.left>=0
      })),{message:`${id} ${width}px`}).toBe(true)
    }
    await row.getByRole('button',{name:action}).click()
    await expect(page.getByRole('dialog',{name:title})).toBeVisible()
    if (id==='accounts--archive') {
      await page.getByRole('dialog').getByRole('button',{name:'복원'}).click()
      await expect(page.getByRole('dialog',{name:'이 계정을 복원할까요?'})).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(row.getByRole('button',{name:action})).toBeFocused()
      await row.getByRole('button',{name:action}).press('Enter')
      await page.getByRole('dialog').getByRole('button',{name:'영구 삭제'}).click()
      await expect(page.getByRole('dialog',{name:'저장한 계정 정보를 삭제할까요?'})).toBeVisible()
      await page.keyboard.press('Escape')
      await row.getByRole('button',{name:action}).press('Enter')
      await page.getByRole('dialog').getByRole('button',{name:'복원'}).click()
      await page.getByRole('button',{name:'복원하기'}).click()
      await expect(page.getByText('계정을 복원했습니다.')).toBeFocused()
    }
  }
})

test('모바일에서 조회가 끝나도 첫 필터와 다음 알림 패널, 입금자명의 위치가 유지된다',async ({page}) => {
  for (const [id,target] of [
    ['plans--reminders',page.getByRole('heading',{name:'운영 계정의 구독 알림'})],
    ['plans--catalog',page.getByLabel('요금제 검색')],
    ['activity--history',page.getByLabel('기록 검색')],
    ['buyers--expiring',page.getByLabel('조회 기간')],
    ['buyers--enroll',page.getByText(/^입금자명/)],
  ] as const) {
    const positions = async () => {
      const result = []
      for (const width of [375,390,412]) {
        await page.setViewportSize({width,height:844})
        await expect(target).toBeVisible()
        result.push(await target.evaluate(async node => {
          await document.fonts.ready
          const {x,y} = node.getBoundingClientRect()
          return [x,y]
        }))
      }
      return result
    }
    await story(page,id+'-loading')
    await expect(page.locator('main [aria-busy=true]').first()).toBeVisible()
    const waiting = await positions()
    await story(page,id)
    await expect(target).toBeVisible()
    await expect(page.locator('main [aria-busy=true]')).toHaveCount(0)
    expect.soft(await positions(),id).toEqual(waiting)
  }
})

test('빈 날짜와 선택한 날짜를 구분하고 창 크기 변경과 초기화 후에도 값이 일치한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'activity--history')
  const start = page.getByLabel('시작일',{exact:true})
  const end = page.getByLabel('종료일',{exact:true})
  const unset = page.locator('[data-field]:has(input[type=date][value=""]:not(:focus)) label')
  await expect(start).toHaveValue('')
  await expect(unset).toHaveText(['시작일','종료일'])
  await expect(unset.first()).toHaveCSS('clip-path','none')
  await start.fill('2026-07-11')
  await expect(unset).toHaveCount(1)
  await end.fill('2026-07-31')
  await expect(unset).toHaveCount(0)
  for (const width of [390,430,320,768,820,900,960,1920]) {
    await page.setViewportSize({width,height:844})
    await expect(start).toHaveValue('2026-07-11')
    await expect(end).toHaveValue('2026-07-31')
    const top = await start.evaluate(el => el.getBoundingClientRect().top)
    const next = await end.evaluate(el => el.getBoundingClientRect().top)
    expect(next).toBe(top)
    if (width>=768) {
      const reset = page.getByRole('button',{name:'초기화'})
      expect(await reset.evaluate(el => el.getBoundingClientRect().top)).toBe(top)
    }
  }
  await end.fill('')
  await end.blur()
  await expect(unset).toHaveCount(1)
  await page.getByRole('button',{name:'초기화'}).click()
  await expect(start).toHaveValue('')
  await expect(end).toHaveValue('')
  await expect(unset).toHaveCount(2)
})

test('열람 기록 필터는 태블릿까지 한 줄에 맞고 모바일에서도 기간과 검색 조건을 유지한다',async ({page}) => {
  await story(page,'activity--history')
  const filters = page.getByRole('search',{name:'열람 기록 필터'})
  await filters.getByLabel('기록 검색').fill('계정')
  await filters.getByLabel('시작일').fill('2026-01-01')
  for (const width of [1920,1280,820,768,390,320]) {
    await page.setViewportSize({width,height:945})
    const boxes = await filters.locator('input,select,button:not([data-field] button)').evaluateAll(controls =>
      controls.map(c => c.getBoundingClientRect().toJSON()))
    expect(boxes).toHaveLength(5)
    expect(new Set(boxes.map(b => b.top)).size).toBe(width >= 768 ? 1 : 3)
    expect(boxes.every((b,i) => b.right <= width && (!i || b.top > boxes[i-1].top || b.left >= boxes[i-1].right))).toBe(true)
  }
  await expect(filters.getByLabel('종료일')).toHaveAttribute('min','2026-01-01')
  await expect(filters.getByLabel('기록 검색')).toHaveValue('계정')
  await filters.getByRole('button',{name:'초기화'}).click()
  await expect(filters.getByLabel('시작일')).toHaveValue('')
  await expect(filters.getByLabel('기록 검색')).toHaveValue('')
})

test('계정 상세에서 가족 그룹 구성원의 가입 상태를 확인하고 구매자 상세로 이동한다',async ({page}) => {
  await story(page,'accounts--impact')
  const table = page.getByRole('table',{name:/영향을 확인할 구성원/})
  const row = table.getByRole('row',{name:/지우/})
  for (const width of [1920,820,390,320]) {
    await page.setViewportSize({width,height:945})
    await expect(row.getByRole('cell')).toHaveCount(width >= 768 ? 3 : 2)
    await expect(row).toContainText('가입 확인 필요')
    if (width >= 768) expect(await row.locator('td > div').evaluateAll(cells =>
      cells.every(cell => cell.getBoundingClientRect().height <= 32))).toBe(true)
  }
  await row.getByRole('link',{name:/지우 구매자 상세/}).press('Enter')
  await expect(page.getByRole('heading',{name:/^지우/})).toBeVisible()
})

test('모바일 열람 기록은 날짜, 작업자와 대상을 같은 행에 유지한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'activity--history')
  const row = page.getByRole('table',{name:'열람 기록'}).locator('tbody tr:not([data-state=loading])').first()
  await expect(row.locator('td')).toHaveCount(5)
  const desktop = await row.locator('td').allTextContents()
  expect(desktop[0]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  await expect(page.getByText('한국 시간 기준')).toHaveCount(0)
  await page.setViewportSize({width:768,height:945})
  await expect(row.locator('time')).toHaveText(desktop[0])
  const stamp = row.locator('td').first()
  await expect(stamp).toHaveText(desktop[0])
  expect(await stamp.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.setViewportSize({width:320,height:760})
  await expect(row.locator('td')).toHaveCount(2)
  for(const text of desktop) await expect(row).toContainText(text)
  expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(100)
})

test('모바일 설정은 이름, 현재 값과 작업을 짧은 행 안에서 확인하고 편집한다',async ({page}) => {
  for (const [id,info,dialog] of [
    ['settings--platforms','선택 중','플랫폼 수정'],
    ['settings--channels','텍스트','연락 채널 수정'],
    ['plans--reminders','일 전부터','알림 수정'],
  ]) {
    await page.setViewportSize({width:320,height:760})
    await story(page,id)
    const row = page.locator('main tbody tr:has(button)').first()
    await expect(row).toContainText(info)
    expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(90)
    await row.getByRole('button',{name:/수정/}).click()
    await expect(page.getByRole('heading',{name:dialog})).toBeVisible()
  }
})

test('모바일 만료 목록에서 구매자 이름과 번호가 한 번에 하단 메뉴 위로 올라온다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'buyers--expiring')
  const table = page.getByRole('table',{name:'만료 예정 구매자'})
  const link = table.locator('tbody tr td:first-child a').nth(3)
  await expect(link).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const top = await page.getByRole('navigation',{name:'빠른 이동'}).evaluate(el => el.getBoundingClientRect().top)
  await link.evaluate((el,y) => window.scrollBy(0,el.getBoundingClientRect().bottom-y-8),top)
  await link.focus()
  await expect(link).toBeFocused()
  await expect.poll(() => link.locator('small').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top)
  expect(await link.evaluate(el => el.getClientRects().length)).toBe(1)
})

test('모바일 대시보드에서 만료 기간에 포커스하면 고정 검색창 아래로 보인다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'dashboard--default')
  const period = page.getByLabel('만료 기간')
  await period.evaluate(el => el.scrollIntoView({block:'start'}))
  await period.focus()
  await expect(period).toBeFocused()
  const bottom = await page.getByRole('search').evaluate(el => el.getBoundingClientRect().bottom)
  await expect.poll(() => period.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom)
})

test('모바일에서 Shift+Tab으로 돌아가면 구독 시작일의 라벨까지 보인다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--add-subscription')
  const start = page.getByLabel(/구독 시작일/)
  await expect(start).toBeVisible()
  await page.evaluate(() => window.scrollTo(0,document.documentElement.scrollHeight))
  await page.getByLabel(/확보한 마지막 이용일/).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(start).toBeFocused()
  const bottom = await page.getByRole('banner').evaluate(el => el.getBoundingClientRect().bottom)
  const label = page.getByText('구독 시작일')
  await expect.poll(() => label.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom)
})

test('대시보드에서 다시 위로 이동할 때 할 일 링크가 상단 바에 가리지 않는다',async ({page}) => {
  await page.setViewportSize({width:1280,height:720})
  await story(page,'dashboard--default')
  const link = page.getByRole('link',{name:/전체 보기/}).and(page.locator('[href^="/tasks"]'))
  await expect(link).toBeVisible()
  await page.evaluate(() => window.scrollTo(0,document.documentElement.scrollHeight))
  await link.focus()
  await expect(link).toBeFocused()
  const bottom = await page.getByRole('banner').evaluate(el => el.getBoundingClientRect().bottom)
  await expect.poll(() => link.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom)
})

test('여러 줄 메모는 전화번호와 같은 라벨 간격과 글자 크기를 유지한다',async ({page}) => {
  await story(page,'accounts--edit')
  const memo = page.getByRole('textbox',{name:'메모'})
  await memo.fill('a,b\nc')
  const metrics = (name:string) => page.getByLabel(name).evaluate(el => {
    const label = (el as HTMLTextAreaElement | HTMLInputElement).labels?.[0]
    if (!label) throw new Error('입력 라벨이 없습니다.')
    return [el.getBoundingClientRect().top-label.getBoundingClientRect().top,
      getComputedStyle(label).fontSize,getComputedStyle(el).fontSize]
  })
  for (const width of [1920,820,390]) {
    await page.setViewportSize({width,height:844})
    expect(await metrics('메모')).toEqual(await metrics('전화번호'))
    await expect(memo).toHaveValue('a,b\nc')
  }
})

test('작은 화면에서 계정 요약을 한 행으로 읽고 창을 넓혀도 선택을 유지한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'accounts--list')
  const first = page.getByRole('checkbox',{name:/orbit.001/})
  const row = page.getByRole('row').filter({has:page.getByRole('link',{name:/orbit.001.*상세/})})
  await expect(first).toHaveCount(0)
  await expect(row).toContainText('서버 01')
  await expect(row).toContainText('Google AI Pro 5TB')
  await expect(row).toContainText('+1')
  await expect(row.getByRole('link',{name:/상세/})).toBeVisible()
  expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(84)
  await page.getByRole('button',{name:'계정 선택',exact:true}).click()
  await first.check()
  for (const width of [320,767,768,1279,1280,390]) {
    await page.setViewportSize({width,height:844})
    await expect(first).toBeChecked()
    await expect(page.getByRole('link',{name:/orbit.001.*상세/})).toHaveCount(0)
  }
  await page.getByRole('button',{name:'선택 취소',exact:true}).click()
  await row.getByRole('link',{name:/상세/}).click()
  await expect(page.getByRole('heading',{name:'브라우저 프로필'})).toBeVisible()
})

test('계정 목록의 검색과 첫 열의 시작선을 맞춘다',async ({page}) => {
  await story(page,'accounts--list')
  const main = page.getByRole('main')
  await expect(main.getByRole('link',{name:/orbit.001.*상세/})).toBeVisible()
  for (const width of [1920,1280,820,768]) {
    await page.setViewportSize({width,height:945})
    await expect.poll(() => main.locator('section').first().evaluate(list => {
      const left = list.getBoundingClientRect().left
      return [...list.querySelectorAll('input[type="search"], thead th:first-child, tbody tr:first-child > td:first-child')]
        .map(node => node.getBoundingClientRect().left - left)
    })).toEqual(Array(3).fill(width >= 1280 ? 20:16))
  }
})

test('구매자 목록에서는 입금자와 구독을 확인하고 행 전체에서 상세로 이동한다',async ({page}) => {
  await story(page,'buyers--list')
  const count = page.getByRole('main').getByRole('paragraph').first()
  await expect(count).toHaveText(/^전체 [1-9]\d*명\s*$/)
  const search = page.getByRole('searchbox',{name:'구매자 검색'})
  await search.fill('하늘')
  await expect(count).toHaveText(/^전체 \d+명 중 2명\s*$/)
  const table = page.getByRole('table',{name:'구매자 관리'})
  const link = table.getByRole('link',{name:/하늘.*이서진/})
  const row = table.getByRole('row').filter({has:page.getByRole('link',{name:/하늘.*이서진/})})
  for (const width of [1920,1280,1279,820,768,767,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect(table.getByRole('link')).toHaveCount(2)
    await expect(table.getByRole('button')).toHaveCount(0)
    await expect(row).toContainText('이서진')
    await expect(row).not.toContainText(/구독 \d+건|00127/)
    const reset = page.getByRole('button',{name:'초기화'})
    await expect.poll(() => reset.evaluate(el => el.clientWidth)).toBeLessThanOrEqual(96)
    if (width === 1920) {
      await expect(table.getByRole('columnheader',{name:'가까운 만료일'})).toHaveCSS('text-align','center')
      await expect(row.getByRole('cell').nth(4)).toHaveCSS('text-align','center')
    }
    await expect(table).toContainText('김지우')
    await expect(table).not.toContainText('상세 보기')
    await expect(table.getByRole('columnheader',{name:'동작'})).toHaveCount(0)
  }
  await row.scrollIntoViewIfNeeded()
  const box = await row.getByRole('cell').last().evaluate(el => el.getBoundingClientRect())
  await page.mouse.click(box.x + box.width/2,box.y + box.height/2)
  await expect(page.getByRole('heading',{name:/입금자 이서진/})).toBeVisible()
  await expect(page.getByRole('heading',{name:'하늘 (00127)'})).toBeVisible()
  await page.getByRole('link',{name:'구매자 목록'}).click()
  await expect(search).toHaveValue('하늘')
  await checkLayout(page)
  await page.setViewportSize({width:1440,height:945})
  await link.press('Enter')
  await expect(page.getByText('최근 활동')).toBeVisible()
})

test('대시보드 이용 중인 구매자 목록에서 상세를 확인하고 돌아와도 필터가 남는다',async ({page}) => {
  await story(page,'buyers--active')
  await page.getByRole('table',{name:'구매자 관리'}).getByRole('link').first().click()
  await page.getByRole('link',{name:'구매자 목록'}).click()
  await expect(page.getByRole('combobox',{name:'상태'})).toHaveValue('active')
})

test('통합 검색에서는 구매자 요약을 계속 열고 닫을 수 있다',async ({page}) => {
  await story(page,'dashboard--search')
  const selected = page.getByRole('button',{name:/하늘.*이서진.*요약/})
  await expect(selected).toHaveAttribute('aria-expanded','true')
  for (const width of [1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect(page.getByRole('heading',{name:/입금자 이서진/})).toBeVisible()
    await checkLayout(page)
  }
  await selected.click()
  await expect(selected).toHaveAttribute('aria-expanded','false')
})

test('배정 금액을 확인할 때 요금제 통화가 보이고 직접 입력 칸이 이용 기간 옆에 남는다',async ({page}) => {
  await story(page,'buyers--quote')
  const duration = page.getByRole('combobox',{name:'이용 기간'})
  const plan = page.getByRole('combobox',{name:'요금제',exact:true})
  await duration.selectOption('custom')
  const months = page.getByRole('spinbutton',{name:/개월 수/})
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(() => plan.evaluate((el:HTMLSelectElement) => {
      const style = getComputedStyle(el)
      const canvas = document.createElement('canvas').getContext('2d')
      if (!canvas) throw new Error('선택 항목의 글자 폭을 측정할 수 없습니다.')
      canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      return canvas.measureText(el.selectedOptions[0].text).width + parseFloat(style.paddingInlineStart) +
        parseFloat(style.paddingInlineEnd) <= el.clientWidth
    })).toBe(true)
    if (width > 320) await expect.poll(async () => (await duration.boundingBox())?.y === (await months.boundingBox())?.y).toBe(true)
    await checkLayout(page)
  }
})

test('구매자 등록의 채널 추가 버튼과 입력 높이가 같고 도움말은 라벨 곁에 표시한다',async ({page}) => {
  await page.setViewportSize({width:1920,height:945})
  await story(page,'buyers--enroll')
  const select = page.getByRole('combobox',{name:'연락 채널'})
  await select.selectOption('sms')
  const phone = page.getByRole('textbox',{name:/전화번호/})
  const add = page.getByRole('button',{name:'채널 추가'})
  const help = page.getByRole('button',{name:'초대 이메일 도움말'})
  for (const width of [1920,1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    const rect = (el:Element) => el.getBoundingClientRect().height
    expect(await add.evaluate(rect)).toBe(await phone.evaluate(rect))
    expect(await add.evaluate(rect)).toBe(await select.evaluate(rect))
    if (width >= 1280) {
      const top = (el:Element) => el.getBoundingClientRect().top
      expect(await add.evaluate(top)).toBeCloseTo(await select.evaluate(top),0)
    }
    const label = await page.getByText('초대 이메일',{exact:true}).evaluate(el => el.getBoundingClientRect().right)
    const icon = await help.locator('svg').evaluate(el => el.getBoundingClientRect().left)
    expect(icon - label).toBeCloseTo(4,0)
    await help.click()
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeInViewport({ratio:1})
    expect(await tip.evaluate(rect)).toBe(40)
    await page.keyboard.press('Escape')
    await expect(tip).toBeHidden()
  }
})

test('모바일 구매자 등록은 단계와 화면 폭이 바뀌어도 입력을 보존하고 마지막에만 금액을 확인한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'buyers--enroll')
  const nickname = page.getByRole('textbox',{name:'카카오톡 닉네임'})
  const next = page.getByRole('button',{name:'구독과 자리 선택'})
  const plan = page.getByRole('combobox',{name:'요금제'})
  await expect(nickname).toBeVisible()
  await next.click()
  await expect(nickname).toBeFocused()
  await nickname.fill('새봄')
  await page.getByRole('textbox',{name:'입금자명'}).fill('예시 입금자')
  await next.click()
  await expect(nickname).toBeHidden()
  await plan.selectOption('2')
  await page.getByRole('button',{name:'이전',exact:true}).click()
  await expect(nickname).toHaveValue('새봄')
  await next.click()
  await expect(plan).toHaveValue('2')
  const payment = page.getByRole('button',{name:'금액과 입금 확인'})
  const quoteBottom = await page.getByText('예상 청구액').evaluate(el => el.getBoundingClientRect().bottom)
  expect(quoteBottom).toBeLessThanOrEqual(await payment.evaluate(el => el.getBoundingClientRect().top))
  await payment.click()
  const period = page.locator('p').filter({hasText:'(첫 회차 종료'})
  await expect(period).toBeVisible()
  expect(await period.innerText()).toMatch(/^\d{4}-\d{2}-\d{2} ~ \d{4}-\d{2}-\d{2}\n\(첫 회차 종료 \d{4}-\d{2}-\d{2}\)$/)
  await page.getByRole('checkbox',{name:'입금을 확인했습니다'}).check()
  const memo = page.getByRole('textbox',{name:'입금 메모'})
  await memo.fill('이메일 추후 확인')
  for (const width of [820,1280,390]) {
    await page.setViewportSize({width,height:844})
    await expect(plan).toBeVisible({visible:width >= 768})
    await expect(memo).toHaveValue('이메일 추후 확인')
    if (width === 1280) await nickname.clear()
  }
  await checkLayout(page)
  const review = page.getByRole('button',{name:'금액 확인',exact:true})
  await review.click()
  await expect(nickname).toBeFocused()
  await nickname.fill('새봄')
  await next.click()
  await payment.click()
  await expect(memo).toHaveValue('이메일 추후 확인')
  await review.click()
  await expect(page.getByRole('dialog')).toContainText('예시 입금자 (초대 이메일 미등록)')
  await expect(page.getByRole('dialog')).toContainText('실제 입금')
})

test('응답 유실 후 같은 요청을 다시 보내도 입금 합계와 구매자 수가 늘지 않는다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'buyers--lost-response')
  const retry = page.getByRole('button',{name:'같은 요청 재시도'})
  await expect(retry).toBeFocused()
  await expect(page.getByRole('button',{name:'등록 확정'})).toHaveCount(0)
  const amount = (await page.getByRole('dialog').innerText()).match(/청구 합계 ([\d,]+원)/)?.[1]
  expect(amount).toBeTruthy()
  await checkLayout(page)
  await retry.press('Enter')
  await expect(page.getByText(new RegExp(`입금 합계 ${amount}`))).toBeVisible()
  await page.getByRole('link',{name:'구매자 목록'}).click()
  await page.getByRole('searchbox',{name:'구매자 검색'}).fill('예시 입금자')
  await expect(page.getByText(/전체 \d+명 중 1명/)).toBeVisible()
})

test('대시보드 만료 카드와 알림은 이전 목록 필터를 물려받지 않는다',async ({page}) => {
  await story(page,'buyers--expiring')
  const period = page.getByRole('combobox',{name:'조회 기간'})
  await period.selectOption('0')
  await page.getByRole('link',{name:'대시보드',exact:true}).first().click()
  const card = page.getByRole('link',{name:/일 내 만료 예정/})
  const people = (await card.innerText()).replace(/\s/g,'').match(/예정(\d+)명/)?.[1]
  expect(people).toBeDefined()
  await card.click()
  await expect(period).toHaveValue('')
  await expect(page.getByText(new RegExp(`^${people}명 \\(구독`))).toBeVisible()
  const bell = page.getByRole('link',{name:/오늘 할 일 \d+건/})
  await bell.click()
  const kind = page.getByRole('combobox',{name:'유형'})
  await kind.selectOption('schedule')
  await bell.click()
  await expect(kind).toHaveValue('')
  await page.getByRole('link',{name:'대시보드',exact:true}).first().click()
  const seats = page.getByRole('link',{name:/신규 배정 후보/})
  const count = (await seats.innerText()).match(/(\d+)\s*석/)?.[1]
  expect(count).toBeDefined()
  await seats.click()
  await expect(page.getByRole('combobox',{name:'배정 상태'})).toHaveValue('open')
  await expect(page.getByText(`${count}석`,{exact:true})).toBeVisible()
  await checkLayout(page)
})

test('환불 철회에서 돌아오면 입력값을 유지하고 철회 이력은 산정 근거와 구분한다',async ({page}) => {
  await story(page,'buyers--refund')
  const form = page.getByRole('dialog')
  const click = (name:string) => page.getByRole('button',{name,exact:true}).click()
  await expect(form.getByLabel('환불 사유')).toBeVisible()
  await expect(form.getByRole('option',{name:'초대 지연'})).toHaveCount(0)
  await form.getByLabel('환불 사유').selectOption('cancel')
  await form.getByLabel('접수 메모').fill('해지 요청')
  await click('접수 저장')
  await click('환불 금액 확인')
  const fields = {'정상 제공분':'4800','확인한 미회수 손실':'500','공제액':'200','환불 예정액':'2800','산정 근거':'합의된 금액'}
  for (const [name,value] of Object.entries(fields)) await form.getByLabel(name).fill(value)
  const verified = form.getByRole('checkbox',{name:/약정과 적용 요건/})
  await verified.check()
  await click('요청 철회')
  await expect(form.getByLabel('철회 사유')).toBeVisible()
  await click('돌아가기')
  for (const [name,value] of Object.entries(fields)) await expect(form.getByLabel(name)).toHaveValue(value)
  await expect(verified).toBeChecked()
  await click('금액 확정')
  await click('송금 확인')
  await click('요청 철회')
  await form.getByLabel('철회 사유').fill('이용 유지로 변경')
  await click('철회 기록')
  await page.getByText('요청 철회',{exact:true}).click()
  const detail = page.locator('details[open]').filter({hasText:'해지 요청'})
  await expect(detail).toContainText('합의된 금액')
  await expect(detail).toContainText('이용 유지로 변경')
  await expect(detail).toContainText('500원')
  await expect(detail).toContainText('2,800원')
})

test('연장 확정 버튼은 좁은 화면에서도 보이고 키보드 입력을 가리지 않는다',async ({page,browserName}) => {
  await story(page,'buyers--renew')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading',{name:'연장 합계 7,800원'})).toBeVisible()
  await expect(dialog.getByText('(4,800원 + 3,000원) × 1개월')).toBeVisible()
  const confirm = dialog.getByRole('button',{name:'입금 및 연장 확정'})
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('checkbox',{name:'입금을 확인했습니다'}).check()
  for (const [width,height] of [[390,844],[320,720],[820,1180],[1280,720],[1920,945]]) {
    await page.setViewportSize({width,height})
    await dialog.evaluate(el => { el.scrollTop = 0 })
    await expect(confirm).toBeInViewport({ratio:1})
    const rows = await dialog.getByRole('radio').evaluateAll(options => {
      const top = options.map(el => el.getBoundingClientRect().top)
      return [...new Set(top)].map(y => top.filter(value => value === y).length)
    })
    expect(rows).toEqual(width < 560 ? [3,3]:[6])
    await expect(dialog.locator('input[type=date]').first()).toBeHidden()
    const memo = dialog.getByLabel(/^입금 메모/)
    await memo.focus()
    await expect.poll(async () => {
      const top = await confirm.evaluate(el => el.getBoundingClientRect().top)
      return memo.evaluate((el,y) => el.getBoundingClientRect().bottom <= y,top)
    }).toBe(true)
    // macOS WebKit의 기본 Tab 이동은 버튼을 건너뛴다.
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
    await memo.press(tab)
    const cancel = dialog.getByRole('button',{name:'취소',exact:true})
    await expect(cancel).toBeFocused()
    await cancel.press(tab)
    await expect(confirm).toBeFocused()
  }
  await checkLayout(page)
})

test('두 구독을 한 번에 연장해도 한 건의 합산 입금만 기록한다',async ({page}) => {
  await story(page,'buyers--renewed')
  await expect(page.getByText(/청구 합계 15,600원, 입금 합계 15,600원/)).toBeVisible()
  for (const kind of ['신규','연장']) {
    await expect(page.getByText(new RegExp(`^${kind} [0-9-]+ ~ [0-9-]+`))).toHaveCount(2)
  }
  await checkLayout(page)
})

test('미배정 연장료와 전액 반환된 신청은 기존 입출금 이력을 남긴다',async ({page}) => {
  await story(page,'buyers--prepaid')
  await page.getByRole('checkbox',{name:/구매자와 대조/}).check()
  await page.getByRole('button',{name:'입금 및 연장 확정'}).click()
  await expect(page.getByText(/청구 합계 12,600원, 입금 합계 12,600원/)).toBeVisible()
  await story(page,'buyers--returned')
  await expect(page.getByRole('checkbox',{name:'전액 환불한 신청 취소'})).toBeChecked()
  await page.getByRole('textbox',{name:'변경 사유'}).fill('이용 전 전액 환불 확인')
  await page.getByRole('button',{name:'기간 변경 저장'}).click()
  await expect(page.getByRole('button',{name:'자리 반환 확인'})).toBeVisible()
  await expect(page.getByText(/청구 합계 0원, 입금 합계 .+, 환불 합계/)).toBeVisible()
})

test('기존 자리에 다른 상품을 등록해도 같은 초대가 두 번 생기지 않는다',async ({page}) => {
  await story(page,'buyers--existing-seat')
  await page.getByRole('button',{name:'등록 확정'}).click()
  await expect(page.getByText(/기존 2번 자리에 YouTube Premium 추가/)).toBeVisible()
  await expect(page.getByRole('link',{name:/그룹 02 \(자리/})).toHaveCount(1)
  await page.getByRole('button',{name:'입금 확인',exact:true}).click()
  await expect(page.getByRole('dialog').getByLabel(/^입금자명/)).toHaveValue('추가 신청인')
})

test('첫 인증 앱 연결은 좁은 화면에서도 키 입력과 스캔을 모두 지원한다', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page, 'session--setup')
  const qr = page.getByRole('img', {name:'인증 앱 연결용 QR 코드'})
  await expect(qr).toBeVisible({timeout: 8000})
  await expect.poll(() => qr.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  const reveal = page.getByText('직접 입력할 설정 키 보기')
  await reveal.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('ORBIT-PREVIEW-ONLY')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel(/인증 코드/)).toBeFocused()
  await checkLayout(page)
})

test('구독 상세의 새 결제에만 정산에서 저장한 환율을 적용한다',async ({page}) => {
  await story(page,'cash--overview')
  const click = (name:string) => page.getByRole('button',{name,exact:true}).click()
  await click('JPY 환율 입력')
  await page.getByLabel('적용 환율 (원)').fill('935.5')
  await click('예상 환율 저장')
  await page.getByRole('link',{name:'구독비 기록'}).click()
  await page.locator('a[href="/subscriptions/4"]').click()
  const dialog = page.getByRole('dialog')
  await click('카드 청구액 입력')
  await expect(dialog).toContainText('100엔당 920원')
  await click('취소')
  await click('구독비 기록')
  await expect(dialog.getByLabel('적용 환율 (원)')).toHaveValue('935.5')
  await expect(dialog).toContainText('예상 원화 비용 9,355원')
})

test('다른 페이지에서 고른 두 계정의 이메일만 CSV에 담는다',async ({page}) => {
  await story(page,'accounts--export')
  const dialog = page.getByRole('dialog',{name:'계정 내보내기'})
  await expect(dialog.getByRole('button',{name:'2행 다운로드'})).toBeVisible()
  const fields = dialog.getByRole('group',{name:'열 선택'})
  for (const name of ['계정 이름','계정 상태','프로필','구독','국가','신규 배정 허용']) {
    await fields.getByRole('checkbox',{name,exact:true}).uncheck()
  }
  await dialog.getByLabel('파일 형식').selectOption('csv')
  await page.setViewportSize({width:390,height:844})
  await expect(dialog.getByText('2행 1열')).toBeVisible()
  const event = page.waitForEvent('download')
  await dialog.getByRole('button',{name:'2행 다운로드'}).click()
  const csv = await readFile(await (await event).path(),'utf8')
  expect(csv.trim().split(/\r?\n/)).toEqual(['"계정 이메일"','"orbit.001@example.invalid"','"orbit.011@example.invalid"'])
})

test('증빙 선택 오류를 고치고 업로드 전후에 같은 파일을 확인한다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'plans--files')
  const dialog = page.getByRole('dialog',{name:'증빙 파일 추가'})
  const name = '가상 증빙.png'
  const file = dialog.locator('input[type=file]')
  const upload = dialog.getByRole('button',{name:'업로드',exact:true})
  await file.setInputFiles({name,mimeType:'image/png',buffer:Buffer.from('본문')})
  await expect(upload).toBeDisabled()
  await expect(dialog.getByRole('alert')).toBeVisible()
  const buffer = await dialog.getByRole('heading').screenshot()
  await file.setInputFiles({name,mimeType:'image/png',buffer})
  await expect(dialog.getByRole('alert')).toBeHidden()
  await dialog.getByRole('button',{name:'선택 파일 보기'}).click()
  await expect(page.getByRole('img',{name})).toBeVisible()
  await page.getByRole('dialog',{name:'증빙 미리보기'}).getByRole('button',{name:'닫기',exact:true}).click()
  await expect(dialog.getByText(name,{exact:true})).toBeVisible()
  await upload.click()
  await expect(dialog).toBeHidden()
  await page.getByLabel('파일명 검색').fill('증빙'.normalize('NFD'))
  await expect(page.getByText(name,{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'미리보기',exact:true}).click()
  await expect(page.getByRole('img',{name})).toBeVisible()
  await page.keyboard.press('Escape')
  const event = page.waitForEvent('download')
  await page.getByRole('button',{name:'다운로드',exact:true}).click()
  const download = await event
  expect(download.suggestedFilename().normalize()).toBe(name)
  expect((await readFile(await download.path())).equals(buffer)).toBe(true)
})

test('플랫폼 아이콘을 미리 보고 저장한 뒤 제거하면 선택기에서 기본 로고가 다시 보인다',async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await story(page,'settings--platforms')
  const picker = page.getByRole('combobox',{name:/플랫폼 선택/}).locator('img')
  const original = await picker.getAttribute('src') || ''
  const edit = page.getByRole('button',{name:'Google 수정'})
  const save = page.getByRole('button',{name:'변경 저장'})
  await edit.click()
  const buffer = await page.getByRole('heading',{name:'플랫폼 수정'}).screenshot()
  await page.getByLabel('플랫폼 아이콘 파일').setInputFiles({name:'icon.png',mimeType:'image/png',buffer})
  const preview = page.getByAltText('플랫폼 아이콘 미리보기')
  await expect(preview).toBeVisible()
  const selected = `data:image/png;base64,${buffer.toString('base64')}`
  await expect(preview).toHaveAttribute('src',selected)
  await page.setViewportSize({width:320,height:844})
  const lines = (nodes:Element[]) => new Set(nodes.map(node => Math.round(node.getBoundingClientRect().top))).size
  const tabs = page.getByRole('navigation',{name:'설정',exact:true}).getByRole('link')
  await expect(tabs).toHaveCount(5)
  expect(await tabs.evaluateAll(lines)).toBe(1)
  const controls = page.getByRole('button',{name:/^아이콘 (변경|제거)$/})
  await expect(controls).toHaveCount(2)
  expect(await controls.evaluateAll(lines)).toBe(1)
  await expect(picker).toHaveAttribute('src',original)
  await save.click()
  await expect(picker).toHaveAttribute('src',selected)
  await edit.click()
  await page.getByRole('button',{name:'아이콘 제거'}).click()
  await expect(page.getByRole('tooltip')).toBeHidden()
  await save.click()
  await expect(picker).toHaveAttribute('src',original)
})

test('사이드바와 상단에서 추가한 플랫폼을 선택하고 메뉴 밖을 누르면 닫는다', async ({page}) => {
  await story(page,'settings--platforms')
  const name = '테스트계정'.repeat(16)
  await page.getByRole('textbox',{name:/플랫폼 이름/}).fill(name)
  await page.getByRole('button',{name:'플랫폼 추가'}).click()
  await expect(page.getByText(`${name} 등록 완료`)).toBeVisible()
  const picker = page.getByRole('combobox',{name:/플랫폼 선택/})
  const list = page.getByRole('listbox',{name:'플랫폼'})
  for (const width of [1920,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect(picker).toHaveCount(1)
    await picker.click()
    await expect(list.getByRole('option',{name})).toBeVisible()
    await expect.poll(() => list.evaluate(el => el.scrollWidth-el.clientWidth)).toBe(0)
    await page.mouse.click(width-4,90)
    await expect(list).toBeHidden()
  }
  await picker.click()
  await list.getByRole('option',{name}).click()
  await expect(picker).toHaveAttribute('title',name)
  await expect(picker).toBeFocused()
  await picker.press('Home')
  await picker.press('Enter')
  await expect(picker).toHaveAttribute('title','Google')
})
