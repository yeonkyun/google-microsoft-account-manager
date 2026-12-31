import { modes, type Plan } from '../features/subscriptions/model'
import { ApiError } from '../shared/http/request'
import { validCost } from '../shared/money'

export function createPlans(): Plan[] {
  return [
    { name:'Google AI Pro 5TB', currency:'JPY', cost:'2900', monthlyWon:4800 },
    { name:'Google AI Pro 5TB', currency:'KRW', cost:'29000', monthlyWon:4800 },
    { name:'Google One 2TB', currency:'KRW', cost:'9500', monthlyWon:3000 },
    { name:'Google One 2TB', currency:'JPY', cost:'1000', monthlyWon:3000 },
    { name:'YouTube Premium', currency:'KRW', cost:'9500', monthlyWon:4800 },
    { name:'YouTube Premium', currency:'JPY', cost:'1000', monthlyWon:3000 },
  ].map((item,i) => ({ ...item, id: String(i+1), platformId:'google', cycle:1, accountCount:0,hasSubscriptions:false,
    reminderIds:i === 0 ? ['billing','benefit'] : ['billing','trial'],
    mode:'group', workspace:false, perSeat:false, version:0 }))
}

export function savePlan(plans:Plan[], id:string|undefined, input:Plan) {
  const current = plans.find(p => p.id === id)
  if (id && (!current || current.version !== input.version)) {
    throw new ApiError('VERSION_CONFLICT','요금제가 변경되었습니다. 목록에서 최신 정보를 확인하세요.',409)
  }
  const name = input.name.trim()
  const { platformId,currency,cost,monthlyWon,cycle,mode,workspace,perSeat,pendingSeats } = input
  if (!name || !platformId || (current && platformId !== current.platformId) || !validCost(cost,currency) ||
    !Number.isSafeInteger(monthlyWon) || monthlyWon < 0 || ![1,12].includes(cycle) ||
    !Object.hasOwn(modes,mode) || (workspace && mode !== 'member') || (!workspace && perSeat) ||
    (workspace && pendingSeats !== 'accept' && pendingSeats !== 'send')) {
    throw new ApiError('INVALID_PLAN','금액의 소수 자릿수와 공유 방식을 확인하세요.',400)
  }
  if (plans.some(p => p !== current && p.platformId === platformId && p.name.toLowerCase() === name.toLowerCase() && p.currency === currency)) {
    throw new ApiError('PLAN_DUPLICATE','같은 이름과 통화로 등록한 요금제가 있습니다.',409)
  }
  if (current?.hasSubscriptions && (currency !== current.currency || mode !== current.mode ||
    workspace !== current.workspace || !!perSeat !== current.perSeat || (workspace && pendingSeats !== current.pendingSeats))) {
    throw new ApiError('PLAN_IN_USE','연결된 구독이 있습니다. 다른 계약은 새 요금제로 등록하세요.',409)
  }
  const saved: Plan = { id:id || crypto.randomUUID(), platformId, name, currency, cost, cycle, mode,
    monthlyWon, workspace, perSeat:!!perSeat, pendingSeats: workspace ? pendingSeats : undefined,
    reminderIds:[...new Set(input.reminderIds || [])],
    version: current ? current.version+1 : 0, accountCount:current?.accountCount ?? 0,hasSubscriptions:!!current?.hasSubscriptions }
  if (current) Object.assign(current,saved)
  else plans.push(saved)
  return structuredClone(saved)
}
