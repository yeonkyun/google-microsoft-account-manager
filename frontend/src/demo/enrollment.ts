import {type BuyerRecord, type Enrollment, existingSeat, type Payment} from '../features/buyers/model'
import { quote } from '../features/buyers/quote'
import { type Family, type Group, occupied, usedAddress, vacancies } from '../features/groups/model'
import type { Channel } from '../features/settings/channels'
import { ApiError } from '../shared/http/request'
import { contactFor } from './contacts'
import { saveMember } from './members'
import { receipt } from './transactions'

export function enroll(buyers:BuyerRecord[],channels:Channel[],families:Family[],groups:Group[],input:Enrollment) {
  const {platformId,groupId,buyerId,contact,lines,version} = input
  const payer = input.payer.trim()
  const email = input.email.trim()
  const family = families.find(f => f.id === groupId && f.platformId === platformId)
  const group = groups.find(g => g.id === family?.id)
  const existing = buyers.find(b => b.id === buyerId && b.platformId === platformId)
  if (!group || !family || !payer || (buyerId ? !existing:!contact) ||
      (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
    throw new ApiError('INVALID_REQUEST','구매자, 관리 계정, 초대 이메일을 확인하세요.',400)
  }
  const known = email && families.some(f => f.platformId === platformId && f.members.some(m => usedAddress(m,email.toLowerCase())))
  if ((known || existing) && !input.confirmed) {
    throw new ApiError('CHECK_BUYER','기존 구매자와 초대 기록을 먼저 대조하세요.',409)
  }
  if (!lines.length || new Set(lines.map(q => q.subscriptionId)).size !== lines.length ||
      lines.some(q => q.start !== lines[0].start || !Number.isSafeInteger(q.amount) || q.amount < 0)) {
    throw new ApiError('INVALID_LINES','구독과 초대 예정일을 확인하세요.',400)
  }
  const total = lines.reduce((n,q) => n+q.amount,0)
  if (!Number.isSafeInteger(total)) throw new ApiError('INVALID_TOTAL','합계가 너무 큽니다.',400)
  const payment:Payment|undefined = input.payment ? receipt(input.payment,payer,total) : undefined
  const time = new Date().toISOString()
  const number = String(buyers.reduce((n,b) => Math.max(n,Number(b.number)),0)+1).padStart(5,'0')
  const buyer:BuyerRecord = existing || {
    id:crypto.randomUUID(),number,platformId,payer,contacts:contact ? [contactFor(channels,contact)] : [],
    memo:'',version:0,terms:[],payments:[],events:[{time,title:'구매자 등록'}],
  }
  const fresh = lines.map(q => {
    const sub = group.subscriptions.find(s => s.id === q.subscriptionId)
    return sub && quote(sub,q.start,q.months,q.basis)
  })
  const different = fresh.some((q,i) => !q || q.end !== lines[i].end || q.amount !== lines[i].amount ||
    q.monthlyWon !== lines[i].monthlyWon || q.months !== lines[i].months || q.name !== lines[i].name)
  const reuse = existing && input.memberId ? existingSeat(group,existing,input.memberId):undefined
  const target = reuse?.group || group
  const seatConflict = input.memberId ? !reuse || !!input.newSeat || reuse.seat.email !== email :
    occupied(family).some(m => email && m.email.toLowerCase() === email.toLowerCase()) ||
    (existing && !input.newSeat && families.some(f => occupied(f).some(m => m.buyerId === existing.id)))
  const blocked = seatConflict || family.version !== version || lines.some(q => !vacancies(target,q.subscriptionId,q.start).count)
  const unassigned = different || blocked
  if (unassigned && !payment) {
    if (blocked) throw new ApiError('SEAT_TAKEN','자리나 가입 정보가 변경되었습니다. 다른 자리 또는 기존 배정을 확인하세요.',409)
    throw new ApiError('QUOTE_CHANGED','금액 또는 제공 기한이 바뀌었습니다. 다시 계산하세요.',409)
  }
  if (!unassigned) {
    const orderId = crypto.randomUUID()
    const member = reuse?.seat || saveMember(family,{version,label:buyer.contacts[0].value,email,status:'ready'})
    if (!reuse) {
      const assigned = family.members.find(m => m.id === member.id)
      if (assigned) assigned.buyerId = buyer.id
    }
    for (const q of fresh) {
      if (q) buyer.terms.push({id:crypto.randomUUID(),orderId,memberId:member.id,subscriptionId:q.subscriptionId,expectedPayer:payer,
        name:q.name,start:q.start,end:q.end,monthlyWon:q.monthlyWon,amount:q.amount,quote:q})
    }
    if (payment) payment.orderId = orderId
    buyer.events.push({time,title:reuse ? `${family.name} · 기존 자리 ${member.slot} · ${lines.map(q => q.name).join(' · ')} 추가` :
      `${family.name} · 자리 ${member.slot} 배정 · ${email ? '이메일 등록':'이메일 미등록'}`})
  }
  if (payment) {
    buyer.payments.push(payment)
    buyer.events.push({time,title:unassigned ? '미배정 입금 확인':'입금 확인'})
  }
  if (!existing) buyers.push(buyer)
  buyer.version++
  return {id:buyer.id,unassigned}
}
