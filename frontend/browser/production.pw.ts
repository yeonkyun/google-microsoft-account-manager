import { expect, test } from '@playwright/test'

test('운영 빌드는 서버가 없을 때 체험 자료로 전환하지 않는다',async ({page}) => {
  await page.goto('/accounts')
  await expect(page.getByRole('heading',{name:'서버에 연결할 수 없습니다.'})).toBeVisible()
  await expect(page.getByText('체험용')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'다시 시도'})).toBeVisible()
})

test('운영 화면은 인증을 마친 뒤 업무를 열고 로그아웃을 서버에 전달한다',async ({page}) => {
  const calls:string[] = []
  let state = 'anonymous'
  await page.route('**/api/v1/**',route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice('/api/v1'.length)
    calls.push(path)
    if (req.method() !== 'GET') expect(req.headers()['x-csrf-token']).toBe('demo-only')
    if (path === '/csrf') return route.fulfill({json:{token:'demo-only'}})
    if (path === '/session/login') state = 'verify'
    if (path === '/session/verify') state = 'active'
    if (path === '/session/logout') {
      state = 'anonymous'
      return route.fulfill({status:204})
    }
    if (path.startsWith('/session')) return route.fulfill({json:{state,name:'예시 운영자'}})
    expect(state).toBe('active')
    return route.fulfill({json:path === '/platforms' ? [{id:'google',name:'Google'}]:[]})
  })
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.getByLabel(/이메일/).fill('operator@example.invalid')
  await page.getByLabel(/비밀번호/).fill('fictional-only')
  await page.getByRole('button',{name:'로그인',exact:true}).click()
  await expect(page.getByRole('heading',{name:'2단계 인증'})).toBeVisible()
  expect(calls).toEqual(['/session','/csrf','/session/login'])
  await page.getByLabel(/인증 코드/).fill('123456')
  await page.getByRole('button',{name:'인증 후 계속'}).click()
  await expect(page.getByRole('heading',{name:'대시보드'})).toBeVisible()
  await expect(page.getByText('체험용')).toHaveCount(0)
  await page.setViewportSize({width:1440,height:945})
  await Promise.all([
    page.waitForResponse('**/api/v1/session/logout'),
    page.getByRole('button',{name:'로그아웃'}).click(),
  ])
  await expect(page.getByRole('heading',{name:'운영자 로그인'})).toBeVisible()
  expect(state).toBe('anonymous')
})

test('권한 부족은 재확인할 수 있고 세션 만료는 로그인 화면으로 돌아간다',async ({page}) => {
  let denied = true
  await page.route('**/api/v1/**',route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/session')) return route.fulfill({json:{state:'active',name:'예시 운영자'}})
    if (path.endsWith('/platforms')) return route.fulfill({json:[{id:'google',name:'Google'}]})
    if (path.endsWith('/csrf')) return route.fulfill({json:{token:'demo-only'}})
    if (path.endsWith('/activity') && denied) return route.fulfill({status:403,json:{code:'ACCESS_DENIED'}})
    if (path.endsWith('/accounts/search')) return route.fulfill({status:401,json:{code:'AUTH_REQUIRED'}})
    return route.fulfill({json:[]})
  })
  await page.goto('/activity')
  await expect(page.getByRole('heading',{name:'접근 권한이 없습니다'})).toBeVisible()
  denied = false
  await page.getByRole('button',{name:'권한 다시 확인'}).click()
  await expect(page.getByRole('table',{name:'열람 기록'})).toBeVisible()
  await page.getByRole('link',{name:'계정 관리'}).click()
  await expect(page.getByRole('heading',{name:'운영자 로그인'})).toBeVisible()
  await expect(page.getByText(/세션이 만료/)).toBeVisible()
})

test('그룹 편집 중 백그라운드 조회가 저장 기준 버전을 바꾸지 않는다',async ({page}) => {
  const linked = {id:'4',accountId:'2',sharing:false,plan:{name:'공유 요금제',currency:'KRW',mode:'group'}}
  let group = {id:'1',name:'시작 그룹',accountId:'2',email:'team@example.invalid',accountStatus:'active',
    version:0,capacity:5,extra:0,members:[],subscriptions:[linked],subscriptionIds:[linked.id]}
  await page.route('**/api/v1/**',route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice('/api/v1'.length)
    if (path === '/session') return route.fulfill({json:{state:'active',name:'예시 운영자'}})
    if (path === '/csrf') return route.fulfill({json:{token:'demo-only'}})
    if (path === '/platforms') return route.fulfill({json:[{id:'google',name:'Google'}]})
    if (path === '/account-options') return route.fulfill({json:[{id:group.accountId,email:group.email}]})
    if (path === '/groups') return route.fulfill({json:[group]})
    if (path === '/groups/1') return route.fulfill({status:409,json:{code:'VERSION_CONFLICT',detail:'그룹 정보가 변경됐습니다.'}})
    return route.fulfill({json:[]})
  })
  await page.goto('/groups/1')
  await page.getByRole('button',{name:'그룹 수정'}).click()
  const draft = page.getByLabel(/^그룹 이름/)
  await draft.fill('입력 중인 그룹')
  await expect(page.getByRole('checkbox',{name:/공유 요금제/})).toBeChecked()
  group = {...group,version:1,name:'다른 탭에서 저장한 그룹'}
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(page.locator('h1')).toHaveText(group.name)
  const saving = page.waitForRequest('**/api/v1/groups/1')
  await page.getByRole('button',{name:'변경 저장'}).click()
  expect((await saving).postDataJSON()).toMatchObject({name:'입력 중인 그룹',version:0,subscriptionIds:[linked.id]})
  await expect(page.getByRole('alert')).toHaveText('그룹 정보가 변경됐습니다.')
  await expect(draft).toHaveValue('입력 중인 그룹')
})

test('구매자 목록 응답이 늦어도 가입 완료한 구성원을 발송 전으로 편집하지 않는다',async ({page}) => {
  const seat = {id:'3',buyerId:'1',label:'예시',groupId:'2',group:'가족',email:'member@example.invalid',
    status:'ready',slot:1,events:[],access:{}}
  const buyer = {id:'1',number:'00001',payer:'예시',contacts:[{id:'1',value:'예시',channel:'채팅'}],
    terms:[{id:'4',orderId:'5',memberId:seat.id,name:'이용권',start:'2026-09-01',end:'2026-09-30',amount:4800}],
    seats:[seat],payments:[],events:[]}
  let current = false
  const group = {id:'2',name:'가족',email:'owner@example.invalid',version:2,subscriptions:[],
    members:[{...seat,status:'joined'}]}
  await page.route('**/api/v1/**',route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1'.length)
    if (path === '/session') return route.fulfill({json:{state:'active',name:'예시 운영자'}})
    if (path === '/platforms') return route.fulfill({json:[{id:'google',name:'Google'}]})
    if (path === '/groups') return route.fulfill({json:[current ? group : {...group,members:[]}]})
    if (path === '/buyers') return route.fulfill({json:[buyer]})
    return route.fulfill({json:[]})
  })
  await page.goto('/buyers/1')
  const reload = page.getByRole('button',{name:'그룹 다시 불러오기'})
  await expect(reload).toBeVisible()
  current = true
  await reload.click()
  await expect(page.getByText('가입 완료',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'초대 관리'}).click()
  await expect(page.getByLabel('초대 상태')).toHaveValue('joined')
})

test('활동이 많아도 상세 패널을 넘치지 않고 초대와 입금 버튼은 묶음별로 정렬된다',async ({page}) => {
  const events = Array.from({length:40},(_,n) => ({title:`활동 기록 ${n}`,time:`2026-08-01T00:${String(n).padStart(2,'0')}:00Z`}))
  const seat = {id:'3',buyerId:'1',label:'예시',groupId:'2',group:'예시 그룹',email:'member@example.invalid',
    status:'joined',slot:1,events:[],access:{}}
  const data:Record<string,unknown> = {
    session:{state:'active',name:'예시 운영자'},platforms:[{id:'google',name:'Google'}],
    groups:[{id:'2',name:'예시 그룹',email:'owner@example.invalid',version:1,subscriptions:[],members:[seat]}],
    buyers:[{id:'1',number:'00001',contacts:[{value:'예시',channel:'채팅'}],payer:'예시',seats:[seat],events,
      terms:[{id:'4',orderId:'5',memberId:seat.id,name:'이용권',start:'2026-07-01',end:'2026-07-31',amount:4800}],
      payments:[{id:'6',payer:'예시',amount:4800,date:'2026-05-01'}]}],
  }
  await page.route('**/api/v1/**',route => route.fulfill({json:data[new URL(route.request().url()).pathname.slice(8)] || []}))
  await page.goto('/buyers/1')
  const history = page.getByRole('list',{name:'최근 활동 목록'})
  const rect = (name:string) => page.getByRole('button',{name,exact:true}).evaluate(el => el.getBoundingClientRect().toJSON())
  await expect(history.getByRole('listitem')).toHaveCount(40)
  for(const width of [1920,1280,820,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect.poll(() => page.getByRole('region',{name:'초대와 가입'}).evaluate(el => {
      const heading = el.querySelector('h2')?.getBoundingClientRect()
      const invite = el.querySelector('button')?.getBoundingClientRect()
      if (!heading || !invite) return Infinity
      return Math.abs(invite.y+invite.height/2-heading.y-heading.height/2)
    })).toBeLessThan(1)
    const [pay,refund] = await Promise.all(['입금 확인','환불 접수'].map(rect))
    expect([pay.x,pay.width,pay.height]).toEqual([refund.x,refund.width,refund.height])
    expect(pay.height).toBe(width < 1280 ? 44:40)
    expect(await history.evaluate(el => el.clientHeight <= 400 && el.scrollHeight > el.clientHeight)).toBe(true)
  }
  await expect(history).toHaveAttribute('tabindex','0')
  await history.press('End')
  await expect(history.getByRole('listitem').last()).toBeInViewport()
})
