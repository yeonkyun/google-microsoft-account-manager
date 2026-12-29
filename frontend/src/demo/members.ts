import { type Family, invitations, type Member, type MemberChange, occupied, shares, usedAddress } from '../features/groups/model'
import { day } from '../shared/dates'
import { validDay } from '../features/buyers/quote'
import { ApiError } from '../shared/http/request'

export function saveMember(group:Family, input:MemberChange, families:Family[] = []) {
  const people = occupied(group)
  const current = people.find(m => m.id === input.id)
  if (input.version !== group.version || (input.id && !current)) {
    throw new ApiError('VERSION_CONFLICT','명단이 바뀌었습니다. 다시 확인하세요.',409)
  }
  const { status, returned } = input
  if (status === 'sent' && ((current?.buyerId && (!input.sent || !input.sentOn)) ||
    (input.sentOn && (!validDay(input.sentOn) || input.sentOn > day())))) {
    throw new ApiError('CONFIRM_SENT','직접 초대를 발송한 날짜와 주소를 확인하세요.',400)
  }
  const label = input.label.trim()
  const email = input.email.trim()
  if (!Object.hasOwn(invitations,status) || !label || (!email && !['ready','released'].includes(status)) ||
      (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
    throw new ApiError('INVALID_MEMBER','표시 이름과 초대 이메일을 확인하세요.',400)
  }
  if (people.some(m => email && m !== current && m.email.toLowerCase() === email.toLowerCase())) {
    throw new ApiError('DUPLICATE','같은 이메일이 이 그룹의 자리를 사용 중입니다.',409)
  }
  const address = email.toLowerCase()
  if (current?.buyerId && address && current.email.toLowerCase() !== address && input.confirmedAddress !== address &&
    families.some(g => g.platformId === group.platformId &&
      g.members.some(m => m.buyerId !== current.buyerId && usedAddress(m,address)))) {
    throw new ApiError('CHECK_BUYER','이 주소의 기존 초대 기록을 먼저 대조하세요.',409)
  }
  if (status === 'released' && (!current || !returned)) throw new ApiError('CONFIRM_RETURN','실제 자리가 비었는지 확인하세요.',400)
  const previous = current?.email && current.email !== email ? current.email : undefined
  if (previous && (!email || !input.reason?.trim() || !input.confirmation?.trim())) {
    throw new ApiError('CONFIRM_CHANGE','주소 변경 사유와 확인 내용을 입력하세요.',400)
  }
  if (!current && (group.extra === null || people.length+group.extra >= group.capacity)) {
    throw new ApiError('FULL','남은 자리와 외부 점유 수를 확인하세요.',409)
  }
  const used = new Set(people.map(m => m.slot))
  let slot = 1
  while (used.has(slot)) slot++
  const access = { ...current?.access }
  for (const [key,value] of Object.entries(input.access || {})) {
    if (group.subscriptionIds.includes(key) && Object.hasOwn(shares,value)) access[key] = value
  }
  const member:Member = { ...current, id:current?.id || crypto.randomUUID(), slot:current?.slot || slot,
    label, email, status, access, events:[...(current?.events || []), {
      status, email, previous, time:new Date().toISOString(),
      sentOn:status === 'sent' ? input.sentOn || day() : undefined,
      reason:previous ? input.reason?.trim():undefined, confirmation:previous ? input.confirmation?.trim():undefined,
    }] }
  if (current) Object.assign(current,member)
  else group.members.push(member)
  group.version++
  return structuredClone(member)
}
