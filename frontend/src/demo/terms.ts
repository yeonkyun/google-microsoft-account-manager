import { type BuyerRecord, latestTerms, unpaid } from '../features/buyers/model'
import { validDay } from '../features/buyers/quote'
import { freeBeforeUse, refundedBeforeUse } from '../features/buyers/refunds'
import type { Group } from '../features/groups/model'
import { through } from '../features/subscriptions/calendar'
import { day } from '../shared/dates'
import { ApiError } from '../shared/http/request'

export type Correction = {id:string;version:number;end:string;declined:boolean;reason:string;cancel?:boolean}

export function editTerm(b:BuyerRecord,groups:Group[],input:Correction) {
  const item = latestTerms(b).find(t => t.id === input.id)
  const reason = input.reason?.trim()
  if (!item || b.version !== input.version) throw new ApiError('VERSION_CONFLICT','최근 이용 내역을 다시 확인하세요.',409)
  if (!reason) throw new ApiError('REASON','변경 사유를 기록하세요.',400)
  const group = groups.find(g => g.members.some(m => m.id === item.memberId && m.status !== 'released'))
  const sub = group?.subscriptions.find(s => s.id === item.subscriptionId)
  const previousEnd = item.end
  let title = '신청 취소'
  if (input.cancel) {
    if (refundedBeforeUse(b,item)) title = '전액 환불 후 신청 취소'
    else if (!freeBeforeUse(item) && !unpaid(b).includes(item)) throw new ApiError('PAID','입금 대기, 이용 전 0원 또는 전액 환불한 신청만 취소할 수 있습니다.',409)
    item.canceled = true
  } else {
    const {end} = input
    if (!validDay(end) || end < item.start ||
        (end > item.end && (!sub?.sharing || !sub.verified || group?.archived || end > through(sub)))) {
      throw new ApiError('INVALID_DATE','이용 시작일과 제공 가능 기한을 확인하세요.',400)
    }
    if (end !== item.end) item.originalEnd ??= item.end
    title = input.declined ? '연장 안 함':'기간 변경'
    item.end = end
    item.declined = !!input.declined
  }
  const period = previousEnd === item.end ? item.end:`${previousEnd} → ${item.end}`
  b.events.push({ time:new Date().toISOString(),title:`${item.name} ${title} (만료일 ${period}, ${reason})` })
  b.version++
  return {version:b.version}
}

export function stillInUse(buyers:BuyerRecord[],memberId:string) {
  return buyers.some(b => b.terms.some(t => t.memberId === memberId && !t.canceled && t.end >= day()))
}
