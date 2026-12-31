import type { Account } from '../features/accounts/model'
import type { Charge } from '../features/cash/costs'
import { active, deals, seatCost } from '../features/subscriptions/calendar'
import { type Contract, type Plan, planName, type SubscriptionInput } from '../features/subscriptions/model'
import { validCost } from '../shared/money'
import { ApiError } from '../shared/http/request'
import { day, shiftDay, shiftMonth } from '../shared/dates'

export function createSubscriptions():Contract[] {
  const today = day()
  return Array.from({ length:19 },(_,i) => {
    const accountId = String(i < 16 ? i+1 : i-15)
    // 저장용량 상품이 있는 첫 세 계정에는 YouTube Premium만 추가한다.
    const planId = String(i < 16 ? i%5+1 : [5,6,5][i-16])
    const deal = i === 0 ? 'student' : i === 7 ? 'trial' : 'regular'
    const nextBill = shiftDay(today,i === 0 ? 8 : i+1)
    return {
      id: String(i+1), version:0, platformId:'google', accountId, planId,
      start:shiftMonth(nextBill,-(i === 14 ? 12 : 1)), nextBill, paidThrough:shiftDay(nextBill,-1),
      maintainUntil:shiftDay(shiftMonth(nextBill,6),-1), endsOn:'', cycle:i === 14 ? 12 : 1,
      cost:deal === 'regular' ? ['2900','29000','9500','1000','9500','1000'][Number(planId)-1] : '0',
      deal, benefitEnd:deal === 'regular' ? '' : shiftDay(today,i === 0 ? 28 : 7), custom:{},
      sharing:i%4 !== 3, verified:i%4 !== 3 && i !== 0, workspaceName:'', tiers:[],
    }
  })
}

export function projectSubscriptions(contracts:Contract[], accounts:Account[], plans:Plan[]) {
  const owners = new Map(accounts.map(a => [a.id,a]))
  const usage = new Map(plans.map(p => [p.id,new Set<string>()]))
  const today = day()
  for (const a of accounts) a.plans = []
  const rows = contracts.map(item => {
    const account = owners.get(item.accountId)
    const plan = plans.find(p => p.id === item.planId)
    if (!plan) throw new Error('연결된 요금제가 없습니다.')
    const row = { ...item, plan, email:account?.email || '삭제된 계정', archived:!account || !!account.archivedAt,deleted:!account }
    if (account && active(row,today)) {
      account.plans.push({ subscriptionId:row.id, name:planName(plan), deal:row.deal })
      usage.get(plan.id)?.add(account.id)
    }
    return row
  })
  const referenced = new Set(contracts.map(c => c.planId))
  for (const p of plans) {
    p.accountCount = usage.get(p.id)?.size || 0
    p.hasSubscriptions = referenced.has(p.id)
  }
  return rows
}

function storagePlan(name:string) {
  return /^google (one|ai pro)(?: [0-9]+(?:\.[0-9]+)? ?(?:gb|tb))?$/.exec(name.toLowerCase().replace(/\s+/g,' '))?.[1]
}

export function saveSubscription(records:Contract[],accounts:Account[],plans:Plan[],charges:Charge[],id:string|undefined,input:SubscriptionInput) {
  const current = records.find(r => r.id === id)
  if (id && (!current || input.version !== current.version)) throw new ApiError('VERSION_CONFLICT','구독 일정이 변경되었습니다.',409)
  const { platformId,accountId,planId,cycle,start,paidThrough,nextBill,maintainUntil,endsOn,deal,custom } = input
  const plan = plans.find(p => p.id === planId && p.platformId === platformId)
  const owner = accounts.find(a => a.id === accountId && a.platformId === platformId)
  const invalid = new ApiError('INVALID_SUBSCRIPTION','관리 계정, 요금제, 비용과 일정 순서를 확인하세요.',400)
  if (!plan || !owner || (!current && owner.archivedAt) ||
      (current && (accountId !== current.accountId || planId !== current.planId))) throw invalid
  if (!Number.isSafeInteger(input.planVersion) || input.planVersion < 0) throw invalid
  if (input.planVersion !== plan.version) throw new ApiError('VERSION_CONFLICT','요금제가 변경됐습니다. 최신 정보를 확인한 뒤 다시 저장하세요.',409)
  const tiers = plan.workspace ? input.tiers.map(t => ({id:t.id, name:t.name.trim(), count:t.count,cost:plan.perSeat ? t.cost:'0'})) : []
  const cost = plan.perSeat ? seatCost(tiers,plan.currency) : input.cost
  if (current?.team?.some(m => m.tierId && !tiers.some(t => t.id === m.tierId)) ||
      tiers.some(t => (current?.team?.filter(m => m.tierId === t.id).length || 0) > t.count)) {
    throw new ApiError('SEATS_IN_USE','배정 중인 좌석을 먼저 변경하세요.',409)
  }
  const workspaceName = plan.workspace ? input.workspaceName.trim() : ''
  const benefitEnd = deal === 'regular' ? '' : input.benefitEnd
  const dates = [start,paidThrough,nextBill,maintainUntil,endsOn,benefitEnd,...Object.values(custom)]
  if (!Object.hasOwn(deals,deal) || !validCost(cost,plan.currency) || ![1,12].includes(cycle) || !start || !paidThrough ||
      dates.some(d => d && (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)) || shiftDay(d,0) !== d || d < start)) ||
      (plan.workspace && (!workspaceName || !tiers.length || new Set(tiers.map(t => t.id)).size !== tiers.length ||
      new Set(tiers.map(t => t.name)).size !== tiers.length || tiers.some(t => !t.name || !Number.isSafeInteger(t.count) || t.count < 1)))) throw invalid
  if (current && nextBill && charges.some(c => c.subscriptionId === id && c.due >= nextBill)) {
    throw new ApiError('CHARGE_CONFLICT','다음 결제일은 이미 기록한 회차 기준일보다 늦어야 합니다.',409)
  }
  const extendsPeriod = !current || start < current.start || (current.endsOn && (!endsOn || endsOn > current.endsOn))
  const product = platformId === 'google' && extendsPeriod && storagePlan(plan.name)
  if (product) {
    const other = product === 'one' ? 'ai pro':'one'
    if (records.some(s => s !== current && s.platformId === platformId && s.accountId === accountId &&
        (!endsOn || s.start <= endsOn) && (!s.endsOn || start <= s.endsOn) &&
        storagePlan(plans.find(p => p.id === s.planId)?.name || '') === other)) {
      throw new ApiError('GOOGLE_STORAGE_OVERLAP','같은 계정에서 Google AI Pro와 Google One의 구독 기간이 겹칩니다. 기존 구독의 실제 종료일 다음 날부터 새 구독을 등록하세요.',409)
    }
  }
  const saved:Contract = { id:id || crypto.randomUUID(), version:current ? current.version+1 : 0, platformId, accountId,planId,
    billingAnchor:current?.start === start && current.cycle === cycle && (!nextBill || nextBill >= (current.billingAnchor || start)) ? current.billingAnchor:undefined,
    start,paidThrough,nextBill,maintainUntil,endsOn,cycle,cost,deal,benefitEnd,custom:{...custom},workspaceName,tiers,
    sharing:plan.mode !== 'none' && !plan.workspace && input.sharing, verified:!plan.workspace && !!input.verified }
  if (current) Object.assign(current,saved)
  else records.push(saved)
  return structuredClone(saved)
}
