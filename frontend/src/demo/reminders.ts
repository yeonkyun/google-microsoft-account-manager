import type { Reminder } from '../features/settings/reminders'
import { ApiError } from '../shared/http/request'

export function defaults(platformId:string): Reminder[] {
  const rules = [
    ['buyer','구매자 만료',7], ['billing','다음 결제',3],
    ['trial','무료 체험 종료',7], ['benefit','학생 혜택 종료',30],
  ] as const
  return rules.map(([kind,name,days]) => ({ id:kind, platformId, version:0, kind, name, days, active:true }))
}

export function saveReminder(rules:Reminder[], id:string|undefined, input: Reminder) {
  const item = rules.find(r => r.id === id && r.platformId === input.platformId)
  const name = input.name.trim()
  if (id && (!item || item.version !== input.version)) throw new ApiError('VERSION_CONFLICT','다른 화면에서 알림이 변경됐습니다.',409)
  if (!name || !Number.isSafeInteger(input.days) || input.days < 0 ||
    Date.now() + input.days*86400000 > Date.parse('9999-12-31') ||
    rules.some(r => r !== item && r.platformId === input.platformId && r.name === name)) {
    throw new ApiError('INVALID_REMINDER','다른 알림과 겹치지 않는 이름과 달력 범위 안의 일수를 입력하세요.',400)
  }
  const saved:Reminder = { id:item?.id || crypto.randomUUID(), name, platformId:input.platformId,
    kind:item?.kind || 'custom', active:input.active, days:input.days, version:item ? item.version+1 : 0 }
  if (item) Object.assign(item,saved)
  else rules.push(saved)
  return saved
}
