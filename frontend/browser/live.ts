import { strict as assert } from 'node:assert'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect, type Page } from '@playwright/test'

const { JAVA_HOME, SPRING_DATASOURCE_URL, SPRING_DATASOURCE_PASSWORD, ORBIT_TEST_PORT,
  TEST_EMAIL, TEST_PASSWORD, APP_JAR } = process.env
assert(ORBIT_TEST_PORT && /^\d+$/.test(ORBIT_TEST_PORT))
assert(SPRING_DATASOURCE_URL === `jdbc:postgresql://127.0.0.1:${ORBIT_TEST_PORT}/postgres`)
assert(SPRING_DATASOURCE_PASSWORD)

const browser = await chromium.launch()

async function run<T>(db:string, use:(page:Page)=>Promise<T>) {
  assert(APP_JAR)
  const url = `jdbc:postgresql://127.0.0.1:${ORBIT_TEST_PORT}/${db}`
  const server = spawn(JAVA_HOME ? `${JAVA_HOME}/bin/java` : 'java',
    ['-jar', APP_JAR, '--server.port=0'], {
      env:{...process.env,SPRING_DATASOURCE_URL:url},timeout:120000,stdio:['ignore','pipe','inherit'],
    })
  const stopped = once(server,'exit')
  try {
    const lines = createInterface({input:server.stdout})
    for await (const line of lines) {
      const port = line.match(/Tomcat started on port (\d+)/)?.[1]
      if (!port) continue
      const page = await browser.newPage({baseURL:`http://127.0.0.1:${port}`,
        locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce',viewport:{width:1920,height:945}})
      page.setDefaultTimeout(8000)
      try {
        return await use(page)
      } finally {
        await page.close()
      }
    }
    throw new Error('서버 시작 실패')
  } finally {
    server.kill()
    await stopped
  }
}

async function login(page:Page, key?:string) {
  assert(TEST_EMAIL && TEST_PASSWORD)
  await page.goto('/login')
  await page.getByLabel(/^이메일/).fill(TEST_EMAIL)
  await page.getByLabel(/^비밀번호/).fill(TEST_PASSWORD)
  await page.getByRole('button',{name:'로그인',exact:true}).click()
  if (!key) {
    await expect(page.getByRole('img',{name:'인증 앱 연결용 QR 코드'})).toBeVisible()
    await page.reload()
    await page.getByText('직접 입력할 설정 키 보기').click()
    key = await page.locator('details code').innerText()
  } else {
    await expect(page.getByRole('heading',{name:'2단계 인증'})).toBeVisible()
  }
  const code = execFileSync('python3',['-c',`
import base64, hmac, sys, time
step = int(time.time()) // 30
digest = hmac.digest(base64.b32decode(sys.stdin.read()), step.to_bytes(8, 'big'), 'sha1')
offset = digest[-1] & 15
print(f"{(int.from_bytes(digest[offset:offset+4], 'big') & 0x7fffffff) % 1000000:06d}")
`],{input:key, encoding:'utf8'}).trim()
  await page.getByLabel(/인증 코드/).fill(code)
  const verified = page.waitForResponse(r=>r.url().endsWith('/api/v1/session/verify'))
  await page.getByRole('button',{name:'인증 후 계속'}).click()
  assert.equal((await verified).status(),200)
  return key
}

function restore() {
  const env = { ...process.env,PGHOST:'127.0.0.1',PGPORT:ORBIT_TEST_PORT,
    PGUSER:'orbit',PGPASSWORD:SPRING_DATASOURCE_PASSWORD }
  const pg = execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim()
  const dump = execFileSync(`${pg}/pg_dump`,['--no-owner','-Fc','postgres'],{env,maxBuffer:16*1024*1024})
  execFileSync(`${pg}/createdb`,['-T','template0','restored'],{env})
  execFileSync(`${pg}/pg_restore`,['--no-owner','--no-privileges','--single-transaction','-d','restored'],{env,input:dump})
}

async function download(page:Page,name:string) {
  const event = page.waitForEvent('download')
  await page.getByRole('button',{name,exact:true}).click()
  const file = await event
  return readFile(await file.path())
}

const email = 'managed@example.invalid'
const product = 'Orbit Sample'
const template = '{$구매자님}\n{$구독이름} {$기간} 연장 시 {$연장금액}입니다.'
const seoul = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'})

async function enterRecords(page:Page) {
  // 복원 도중 월이 바뀌어도 거래는 한 날짜에 기록한다.
  const recordedOn = seoul.format()
  const click = (name:string) => page.getByRole('button',{name,exact:true}).first().click()
  const dialog = page.getByRole('dialog')
  async function confirm(name:string) {
    await click(name)
    await expect(dialog).toBeHidden()
  }

  await page.goto('/settings/platforms')
  await page.getByRole('textbox',{name:/^플랫폼 이름/}).fill('Orbit Demo')
  const uploader = page.getByLabel('플랫폼 아이콘 파일')
  await uploader.setInputFiles({name:'wrong.txt',mimeType:'text/plain',buffer:Buffer.from('not an icon')})
  const errorStack = page.getByRole('region',{name:'오류 알림'})
  await expect(errorStack).toBeVisible()
  await errorStack.getByRole('button').first().click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('textbox',{name:/^플랫폼 이름/})).toHaveValue('Orbit Demo')
  const icon = await page.getByRole('heading',{name:'플랫폼 추가'}).screenshot()
  await page.getByLabel('플랫폼 아이콘 파일').setInputFiles({name:'icon.png',mimeType:'image/png',buffer:icon})
  await expect(page.getByAltText('플랫폼 아이콘 미리보기')).toBeVisible()
  await click('플랫폼 추가')
  await click('Orbit Demo 전환')
  const picker = page.getByRole('combobox',{name:'플랫폼 선택, 현재 Orbit Demo'})
  await expect(picker).toBeVisible()
  await page.reload()
  await expect(picker.locator('img')).toHaveAttribute('src',/^data:image\/png;base64,/)
  await expect.poll(() => picker.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await click('Orbit Demo 수정')
  await click('아이콘 제거')
  await click('변경 저장')
  await expect(page.getByText('Orbit Demo 변경 완료')).toBeVisible()
  await page.reload()
  await expect(picker.locator('[aria-hidden="true"]')).toHaveText('O')
  await click('Google 전환')
  await expect(page.getByRole('combobox',{name:'플랫폼 선택, 현재 Google'})).toBeVisible()

  await page.goto('/accounts/new')
  await page.getByLabel(/^계정 이메일/).fill(email)
  await page.getByLabel(/^확인한 계정 상태/).selectOption('active')
  await click('계정 저장')
  await expect(page.getByRole('heading',{name:email})).toBeVisible()
  const account = new URL(page.url()).pathname
  const proof = await page.getByRole('heading',{name:email}).screenshot()
  await page.reload()
  await expect(page.getByRole('heading',{name:email})).toBeVisible()

  // 서버에서 조회한 결과를 잠시 보류해 응답 전후의 실제 표 위치를 대조한다.
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/accounts/search',async route => {
    const response = await route.fetch()
    await pending
    await route.fulfill({response})
  },{times:1})
  await page.goto('/accounts')
  const list = page.getByRole('table',{name:'계정 관리'})
  const columns = () => list.locator('thead th').evaluateAll(headers =>
    headers.map(h => {
      const {x,y,width} = h.getBoundingClientRect()
      return [x,y,width]
    }))
  const placeholder = list.locator('tbody tr').first()
  let before: number[][]
  try {
    await expect(list).toHaveAttribute('aria-busy','true')
    await expect(page.getByRole('searchbox',{name:'계정 검색'})).toBeVisible()
    await expect(placeholder).toBeVisible()
    await expect(list.getByRole('checkbox')).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    before = await columns()
  } finally {
    release()
  }
  await expect(list.getByRole('link',{name:`${email} 상세`})).toBeVisible()
  await expect(list.getByRole('checkbox')).toHaveCount(0)
  expect(await columns()).toEqual(before)
  await click('계정 선택')
  await expect(list.getByRole('checkbox',{name:email})).toBeVisible()

  await page.goto('/plans/new')
  await page.getByLabel(/^요금제 이름/).fill(product)
  await page.getByLabel(/^공급사 결제 통화/).selectOption('KRW')
  await page.getByLabel(/^공급사 기본 요금/).fill('3000')
  await page.getByLabel(/^공유 방식/).selectOption('group')
  await page.getByLabel(/^구매자 월 이용료/).fill('4800')
  await click('요금제 저장')
  await page.waitForURL(url=>url.pathname==='/plans')
  await click('환율 계산기')
  await dialog.getByLabel(/^외화 결제액/).fill('2727')
  await dialog.getByLabel(/^카드 청구액/).fill('22925')
  await expect(dialog.getByLabel('카드 결제 환율')).toHaveText('100엔당 840.6674원')
  await confirm('예상 환율 저장')

  await page.goto('/subscriptions/new')
  await page.getByRole('combobox',{name:'관리 계정'}).fill(email)
  await page.getByRole('option',{name:email,exact:true}).click()
  await page.getByLabel(/^구독 시작일/).fill(recordedOn)
  await page.getByLabel('가족 공유 사용').check()
  await page.getByLabel('유료 제공 권한과 상품 조건을 확인함').check()
  const end = new Date(Date.now()+400*86400000).toISOString().slice(0,10)
  await page.getByLabel(/^유지 계획 종료일/).fill(end)
  await click('구독 저장')
  await click('구독비 기록')
  await dialog.getByLabel(/^실제 결제일/).fill(recordedOn)
  await confirm('지출 확정')
  const sub = new URL(page.url()).pathname
  await click('파일 업로드')
  await dialog.locator('input[type=file]').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:proof})
  await confirm('업로드')

  await page.goto('/groups')
  await click('그룹 추가')
  await dialog.getByRole('combobox',{name:'관리 계정'}).click()
  await dialog.getByRole('option',{name:email,exact:true}).click()
  await dialog.getByLabel(/^그룹 이름/).fill('예시 그룹')
  await dialog.getByLabel('외부 점유 수').fill('0')
  await dialog.locator('input[name=subscriptions]').check()
  await confirm('그룹 저장')

  await page.setViewportSize({width:390,height:844})
  await page.goto('/buyers/new')
  await page.locator('[name=value]').fill('예시 구매자')
  await page.locator('[name=payer]').fill('가상 입금')
  await click('구독과 자리 선택')
  await page.getByLabel(/^초대 예정일/).fill(recordedOn)
  await page.getByRole('combobox',{name:'이용 기간'}).selectOption('3')
  await click('금액과 입금 확인')
  await page.getByRole('checkbox',{name:'입금을 확인했습니다'}).check()
  await expect(page.locator('input[name=amount]')).toHaveValue('14400')
  await page.getByLabel(/^입금일/).fill(recordedOn)
  await click('금액 확인')
  await expect(dialog).toContainText('청구 합계 14,400원')
  await expect(dialog).toContainText('실제 입금 14,400원')
  await expect(dialog).not.toContainText('−0원')
  expect((await dialog.innerText()).match(/14,400원/g)).toHaveLength(2)
  await dialog.getByRole('button',{name:'취소',exact:true}).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('input[name=amount]')).toHaveValue('14400')
  await click('금액 확인')
  // 서버 반영 후 응답만 유실돼도 재시도에서 입금이 한 번만 잡혀야 한다.
  await page.route('**/api/v1/enrollments',async route=>{
    await expect(dialog.getByRole('button',{name:'취소',exact:true})).toBeDisabled()
    await expect(dialog.getByRole('button',{name:'창 닫기'})).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({response})
    await route.abort('timedout')
  },{times:1})
  await click('등록 확정')
  await click('같은 요청 재시도')
  await expect(page.getByText(/입금 합계 14,400원/).first()).toBeVisible()
  const buyer = new URL(page.url()).pathname
  const register = page.getByRole('button',{name:'이메일 등록'})
  await expect(register).toBeEnabled()
  const invite = page.getByRole('region',{name:'초대와 가입'})
  await expect(invite.getByText('발송 전')).toBeVisible()
  await expect(invite.getByText('미등록',{exact:true})).toBeVisible()
  expect(await register.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(324)

  const refund = page.getByRole('button',{name:'환불 접수'})
  await page.getByRole('button',{name:'미배정 입금 등록'}).press('Tab')
  await expect(refund).toBeFocused()
  await page.setViewportSize({width:320,height:640})
  await expect(refund).toBeFocused()
  const dock = page.getByRole('navigation',{name:'빠른 이동'})
  const limit = await dock.evaluate(el => el.getBoundingClientRect().top)
  await expect.poll(() => refund.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(limit)

  await page.setViewportSize({width:1920,height:945})
  await page.goto('/settings/renewal-message')
  await page.getByRole('textbox',{name:'안내문 내용'}).fill(template)
  await click('안내문 저장')
  await expect(page.getByText('연장 안내문을 저장했습니다.')).toBeVisible()
  await page.goto(buyer)
  await click('이용 연장')
  await dialog.getByRole('radio',{name:'3개월',exact:true}).check()
  await expect(dialog.getByRole('textbox',{name:'안내문'})).toHaveValue('예시 구매자님\nOrbit Sample 3개월 연장 시 14,400원입니다.')
  await dialog.getByRole('checkbox',{name:'입금을 확인했습니다'}).check()
  await dialog.getByLabel(/^입금일/).fill(recordedOn)
  await confirm('입금 및 연장 확정')
  await expect(page.getByText(/입금 합계 28,800원/).first()).toBeVisible()
  const refunds = page.getByRole('button',{name:'환불 접수'})
  await expect(refunds).toHaveCount(2)
  const initial = page.getByText(/^신규 \d{4}-\d{2}-\d{2} ~ /)
  await expect(initial).toHaveCount(1)
  await expect(page.getByText(/^연장 \d{4}-\d{2}-\d{2} ~ /)).toHaveCount(1)
  const firstRefund = page.getByRole('article').filter({has:initial}).getByRole('button',{name:'환불 접수'})
  await expect(firstRefund).toHaveAccessibleDescription(/신규 /)
  await firstRefund.click()
  await dialog.locator('[name=reason]').selectOption('outage')
  await dialog.locator('[name=memo]').fill('테스트 환불')
  await confirm('접수 저장')
  await click('환불 금액 확인')
  await dialog.locator('[name=amount]').fill('2400')
  await confirm('금액 확정')
  await click('송금 확인')
  await dialog.locator('[name=verified]').check()
  await dialog.getByLabel(/^실제 송금일/).fill(recordedOn)
  await confirm('송금 완료 기록')
  await page.goto('/accounts/new')
  const other = 'second@example.invalid'
  await page.getByLabel(/^계정 이메일/).fill(other)
  await page.getByLabel(/^확인한 계정 상태/).selectOption('active')
  await click('계정 저장')
  await expect(page.getByRole('heading',{name:other})).toBeVisible()
  await page.route('**/api/v1/profiles?*',route => route.abort(),{times:1})
  await page.goto('/profiles')
  const error = page.getByRole('alert').filter({hasText:'프로필 목록을 불러오지 못했습니다.'})
  await expect(error).toBeVisible()
  await expect(errorStack).toBeVisible()
  await click('다시 시도')
  await expect(error).toBeHidden()
  await expect(errorStack).toBeHidden()
  await click('프로필 추가')
  await dialog.getByLabel(/^프로필 이름/).fill('순서 확인')
  await confirm('저장')
  await page.getByRole('link',{name:'계정 배치'}).click()
  for (const name of [email,other]) await page.getByRole('checkbox',{name}).check()
  await click('프로필에 배치')
  await confirm('2개 배치')
  const handles = page.getByRole('button',{name:/순서 이동/})
  await expect(handles).toHaveCount(2)
  const first = `${email} 순서 이동`
  await expect(handles.first()).toHaveAccessibleName(first)
  await page.route('**/api/v1/profiles/*',route => route.abort(),{times:1})
  await handles.first().dragTo(handles.last())
  await expect(errorStack).toBeVisible()
  await expect(handles.first()).toBeEnabled()
  await expect(handles.first()).toHaveAccessibleName(first)
  await handles.first().dragTo(handles.last())
  await expect(errorStack).toBeHidden()
  await expect(page.getByText('순서 저장됨')).toBeVisible()
  await page.reload()
  await expect(handles.first()).toHaveAccessibleName(/second@example\.invalid/)
  return {account,buyer,sub,proof,month:recordedOn.slice(0,7)}
}

async function verifyRecords(page:Page, links:Awaited<ReturnType<typeof enterRecords>>) {
  await page.goto('/profiles')
  const trail = page.getByRole('navigation',{name:'이동 경로'})
  await expect(trail.locator('[aria-current=page]')).toHaveText('브라우저 프로필')
  const search = page.getByRole('searchbox',{name:'통합 검색'})
  await search.fill('second@')
  const choices = page.getByRole('listbox',{name:'추천 검색어'})
  await expect(choices.getByRole('option')).toHaveCount(1)
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(search).toHaveValue('second@example.invalid')
  await expect(choices).toBeHidden()
  assert(!page.url().includes('second'))
  const handles = page.getByRole('button',{name:/순서 이동/})
  await expect(handles.first()).toHaveAccessibleName(/second@example\.invalid/)
  await expect(handles.last()).toHaveAccessibleName(/managed@example\.invalid/)

  await page.goto('/settings/renewal-message')
  await expect(page.getByRole('textbox',{name:'안내문 내용'})).toHaveValue(template)
  await page.goto(links.account)
  await expect(page.getByRole('heading',{name:email})).toBeVisible()
  await page.goto(links.sub)
  assert((await download(page,'다운로드')).equals(links.proof))
  await page.goto('/plans')
  await page.getByRole('button',{name:'환율 계산기'}).click()
  await expect(page.getByText(/저장된 환율은.*100엔당 840\.6674원/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/buyers')
  await page.getByRole('searchbox',{name:'구매자 검색'}).fill('가상 입금')
  const buyers = page.getByRole('table',{name:'구매자 관리'})
  await expect(buyers).toContainText('가상 입금')
  await buyers.getByRole('link',{name:/예시 구매자/}).click()
  await expect(page).toHaveURL(url => url.pathname === links.buyer)
  await expect(page.getByText(/입금 합계 28,800원/).first()).toBeVisible()
  await page.goto('/cash')
  await page.getByLabel('정산 월').selectOption(links.month)
  for (const name of [/실제 입금\s*28,800원/,/송금한 환불\s*2,400원/,/확정 구독비\s*3,000원/,/기록 기준 입출금 차액\s*23,400원/]) {
    await expect(page.getByRole('button',{name})).toBeVisible()
  }
  const chart = page.getByRole('region',{name:'기간별 입출금'})
  await page.mouse.move(0,0)
  for (const period of ['월','년']) {
    await chart.getByRole('button',{name:period,exact:true}).click()
    for (const [metric,total] of [['입금','28,800원'],['환불','2,400원'],['구독비','3,000원']]) {
      await chart.getByRole('combobox',{name:'그래프 항목'}).selectOption(metric)
      await expect(chart.getByText(total,{exact:true})).toBeVisible()
    }
  }
  assert(TEST_PASSWORD)
  await page.getByRole('button',{name:'내보내기',exact:true}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^파일 형식/).selectOption('csv')
  await dialog.getByLabel(/^운영자 비밀번호 재확인/).fill(TEST_PASSWORD)
  const csv = (await download(page,'4행 다운로드')).toString('utf8')
  assert.equal(csv.trim().split(/\r?\n/).length,5)
  assert(csv.includes('거래 금액') && !csv.includes('sample.png'))
  await page.goto('/activity')
  await page.getByRole('searchbox',{name:'기록 검색'}).fill('거래 내역')
  const exported = page.getByRole('table',{name:'열람 기록'}).getByRole('row').filter({hasText:'내보내기'}).first()
  await expect(exported).toContainText('거래 내역')
  await expect(exported).toContainText('4건')
  await expect(exported.getByRole('cell').first()).toHaveText(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
  const before = seoul.format()
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'대시보드'})).toBeVisible()
  const today = seoul.format()
  if (today !== before) await page.reload()
  const totals = today.startsWith(links.month)
    ? [/월 입금\s*28,800원/,/환불 완료\s*2,400원/,/확정 구독비\s*3,000원/]
    : [/월 입금\s*0원/,/환불 완료\s*0원/,/확정 구독비\s*0원/]
  for (const name of totals) {
    await expect(page.getByRole('link',{name})).toBeVisible()
  }
}

async function verifyAccountRows(page:Page,create:boolean) {
  const click = (name:string) => page.getByRole('button',{name,exact:true}).click()
  if (create) {
    await page.goto('/accounts/import')
    const rows = Array.from({length:126},(_,i) => `load-${String(i+1).padStart(3,'0')}@example.invalid,검증 ${i+1}`)
    await page.getByLabel('표 붙여넣기').fill(['계정 이메일,계정 이름',...rows].join('\n'))
    await click('미리보기')
    await click('126개 등록')
    await expect(page.getByText(/126개 등록, 0개 건너뜀, 오류 0개/)).toBeVisible()
  }
  await page.setViewportSize({width:390,height:844})
  await page.goto('/accounts')
  const table = page.getByRole('table',{name:'계정 관리'})
  const rows = table.locator('tbody tr')
  const boxes = table.getByRole('checkbox')
  await click('계정 선택')
  await boxes.first().check()
  await click('다음 페이지')
  await expect(boxes.first()).not.toBeChecked()
  await rows.first().click()
  await expect(page.getByText('2개 선택')).toBeVisible()
  await click('프로필에 배치')
  await expect(page.getByRole('dialog')).toContainText('선택한 2개')
  await page.keyboard.press('Escape')
  await page.setViewportSize({width:1280,height:800})
  await expect(boxes.first()).toBeChecked()
  await rows.nth(1).click()
  await expect(page.getByText('3개 선택')).toBeVisible()
  await click('선택 취소')
  await expect(boxes).toHaveCount(0)
  await rows.nth(1).click()
  await expect(page.getByRole('heading',{name:/@example\.invalid$/})).toBeVisible()
  await page.goto('/subscriptions/new')
  await page.setViewportSize({width:320,height:568})
  const field = page.getByRole('combobox',{name:'관리 계정'})
  await field.press('ArrowUp')
  const options = page.getByRole('listbox',{name:'관리 계정'}).getByRole('option')
  await expect(options).toHaveCount(128)
  const last = await options.last().innerText()
  await field.press('Enter')
  await expect(field).toHaveValue(last)
  console.log('PASS 128개 가상 계정, 페이지와 화면 너비 전환, 선택 취소, 상세, 마지막 항목',create ? '저장 직후':'복원 후')
}

try {
  const {key,step,links} = await run('postgres',async page=>{
    const key = await login(page)
    const step = Math.floor(Date.now()/30000)
    const links = await enterRecords(page)
    await verifyRecords(page,links)
    await verifyAccountRows(page,true)
    return {key,step,links}
  })
  restore()
  await run('restored',async page=>{
    if(step===Math.floor(Date.now()/30000)) await delay(30100-Date.now()%30000)
    await login(page,key)
    await verifyRecords(page,links)
    await verifyAccountRows(page,false)
  })
  console.log('PASS 브라우저 첫 로그인, 신청·정산·파일 확인, 복원 후 새 세션 및 재조회')
} finally {
  await browser.close()
}
