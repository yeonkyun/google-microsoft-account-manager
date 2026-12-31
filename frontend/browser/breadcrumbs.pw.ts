import { expect, type Page, test } from '@playwright/test'

const widths = [1920,1280,820,390,320]

async function open(page:Page,story:string) {
  await page.goto(`/iframe.html?viewMode=story&id=orbit-${story}`)
  const main = page.getByRole('main')
  const trail = main.getByRole('navigation',{name:'이동 경로'})
  await expect(trail).toBeVisible()
  await expect(main.getByText('화면을 불러오는 중입니다.')).toHaveCount(0)
  await expect(main.locator('h1')).toHaveCount(1)
  await expect(trail.locator('h1[aria-current=page]')).toBeVisible()
  return trail
}

test('이동 경로를 키보드로 펼치고 상위 목록을 연다',async ({page}) => {
  const nav = await open(page,'navigation--breadcrumbs')
  const list = nav.getByRole('link',{name:'계정 관리'})
  await expect(nav.locator('h1')).toHaveText('계정 수정')
  await expect(list).toHaveCount(0)
  await nav.getByRole('button',{name:'중간 경로 펼치기'}).press('Enter')
  await expect(list).toBeFocused()
  for (const width of widths) {
    await page.setViewportSize({width,height:844})
    await expect(nav.locator('h1')).toBeInViewport({ratio:1})
    await expect.poll(() => nav.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await list.press('Enter')
  await expect(nav.locator('h1')).toHaveText('계정 관리')
  await expect(page.getByRole('table',{name:'계정 관리'})).toBeVisible()
  await nav.getByRole('link',{name:'홈으로 이동'}).click()
  await expect(page.getByRole('heading',{name:'대시보드'})).toBeVisible()
  await expect(nav).toHaveCount(0)
})

test('경로의 마지막 항목이 유일한 화면 제목이며 단일 작업과 같은 줄에 놓인다',async ({page}) => {
  for (const [story,label,action] of [
    ['accounts--archive','보관함','목록으로'], ['plans--catalog','요금제','요금제 등록'],
    ['navigation--guide','이용 안내','오늘 할 일 보기'],
  ]) {
    const nav = await open(page,story)
    await expect(nav.locator('h1')).toHaveText(label)
    const target = page.getByRole('main').getByRole('link',{name:action,exact:true})
    for (const width of widths) {
      await page.setViewportSize({width,height:844})
      await expect.poll(async () => {
        const a = await nav.evaluate(el=>el.getBoundingClientRect())
        const b = await target.evaluate(el=>el.getBoundingClientRect())
        return a.height<=44 && Math.abs(a.top-b.top)<=1 && a.right<=b.left && b.right<=width-16
      },{message:`${story} ${width}`}).toBe(true)
    }
  }
})

test('경로 안에서 상세 이름과 현재 설정, 로딩 중인 화면을 구분한다',async ({page}) => {
  await page.setViewportSize({width:320,height:720})
  for (const [story,title] of [
    ['accounts--detail-loading','계정 상세'], ['accounts--detail','orbit.001@example.invalid'],
    ['buyers--profile','하늘 (00127)'], ['settings--channels','연락 채널'],
  ]) {
    const nav = await open(page,story)
    await expect(nav.locator('h1')).toHaveText(title)
    await expect(nav.locator('h1')).toBeInViewport({ratio:1})
  }
})

test('띄어쓰기가 없는 긴 검색어도 모바일 제목에 온전히 보인다',async ({page}) => {
  await page.setViewportSize({width:375,height:800})
  await page.goto('/iframe.html?viewMode=story&id=orbit-dashboard--default')
  const query = 'A'.repeat(104)
  const box = page.getByRole('searchbox',{name:'통합 검색'})
  await box.fill(query)
  await box.press('Enter')
  const nav = page.getByRole('navigation',{name:'이동 경로'})
  await expect(nav.locator('h1')).toContainText(query)
  await expect(nav.locator('h1')).toBeInViewport({ratio:1})
  expect(await nav.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
})
