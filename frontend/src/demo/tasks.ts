import {day} from '../shared/dates'
import {won} from '../shared/money'
import {type Account,needsAttention,statuses} from '../features/accounts/model'
import {type Buyer,unpaid} from '../features/buyers/model'
import {pendingRefund,reasons,balance,refundedBeforeUse} from '../features/buyers/refunds'
import {type Charge,billable,lastChargedDues} from '../features/cash/costs'
import type {Task} from '../features/dashboard/tasks'
import type {Reminder} from '../features/settings/reminders'
import type {Subscription} from '../features/subscriptions/model'
import {reminderDates} from '../features/subscriptions/calendar'

export function tasks(accounts:Account[],subs:Subscription[],buyers:Buyer[],rules:Reminder[],charges:Charge[]) {
  const today = day()
  const result:Task[] = []
  const deadlines = new Map<string,string>()
  for (const b of buyers) {
    const target = `${b.contacts[0].value} · ${b.number}`
    const path = `/buyers/${b.id}`
    for (const p of b.payments) {
      const r = pendingRefund(p)
      if (!p.orderId && balance(p) > 0 && !r) result.push({id:`p${p.id}`,rank:1,category:'미배정 입금',date:p.date,
        detail:`${won(balance(p))} · 구매자와 배정을 확인하세요.`,action:'입금 확인',target,path})
      if (r) result.push({id:`r${r.id}`,rank:r.due <= today ? 0:2,date:r.due,target,path,action:'환불 처리',
        category:r.status === 'confirmed' ? '환불 송금':'환불 접수',
        detail:`${reasons[r.reason]} · ${p.date} 입금${r.amount ? ` · ${won(r.amount)}`:''}`})
    }
    for (const t of b.terms) {
      if (!t.adjustment || t.adjustment.decision || t.canceled ||
        b.payments.some(p => p.refunds?.some(r => r.termId === t.id && r.status !== 'withdrawn'))) continue
      result.push({id:`a${t.id}`,rank:3,category:'초대일 변경',date:t.adjustment.sentOn,
        detail:`${t.name} · ${t.adjustment.review ? '새 회차와 기간 확인':'안내액과 차액 확인'}`,action:'구매자 보기',target,path})
    }
    const due = unpaid(b)
    const unpaidOrders = new Set(due.map(t => t.orderId))
    if (due.length) result.push({id:`u${b.id}`,rank:6,category:'입금 대기',date:due[0].start,
      detail:`${due.length}건 · ${won(due.reduce((n,t) => n+t.amount,0))}`,action:'입금 확인',target,path})
    const terms = b.terms.filter(t => !t.canceled)
    for (const t of terms) if (t.end > (deadlines.get(t.subscriptionId) || '')) deadlines.set(t.subscriptionId,t.end)
    for (const m of b.seats) {
      if (m.status === 'released') continue
      const held = terms.filter(t => t.memberId === m.id)
      const last = held.map(t => t.end).sort().at(-1)
      const task = {id:`m${m.id}`,target,path,action:'구매자 보기',date:today}
      if (!last) {
        result.push({...task,rank:3,category:'이용 종료',detail:'남은 신청이 없습니다. 실제 자리 반환 여부를 확인하세요.'})
      } else if (last < today) {
        result.push({...task,rank:3,category:'이용 종료',date:last,detail:'연장 또는 자리 반환 여부를 확인하세요.'})
      } else if (m.status === 'failed') {
        result.push({...task,rank:1,category:'가입 확인',detail:`${m.group} · 가입 문제를 확인하세요.`})
      } else if (m.status === 'ready') {
        const settled = held.filter(t => t.end >= today && !unpaidOrders.has(t.orderId))
        if (settled.some(t => !refundedBeforeUse(b,t))) {
          result.push({...task,rank:2,category:m.email ? '초대 대기':'초대 이메일',
            detail:m.email ? '초대 발송 결과를 기록하세요.':'구매자에게 받은 주소를 등록하세요.'})
        } else if (settled.length) {
          result.push({...task,rank:3,category:'계약 확인',detail:'전액 환불 후 신청 취소와 자리 반환 여부를 확인하세요.'})
        }
      } else if (m.status === 'sent') {
        result.push({...task,rank:7,category:'수락 대기',date:m.events.at(-1)?.sentOn || '',detail:`${m.group} · 가입 결과 확인`})
      }
    }
  }
  for (const a of accounts) {
    if (a.archivedAt || !needsAttention(a.accountStatus)) continue
    result.push({id:`a${a.id}`,rank:a.plans.length ? 2:4,category:statuses[a.accountStatus],target:a.email,
      date:'',detail:`연결된 구독 ${a.plans.length}건 · 계정 상태 확인`,action:'계정 확인',path:`/accounts/${a.id}`})
  }
  for (const c of charges) if (c.won === null) result.push({id:`c${c.id}`,rank:5,category:'청구 미확정',date:c.date,
    detail:c.name,target:subs.find(s => s.id === c.subscriptionId)?.email || c.currency,
    action:'지출 확인',path:`/subscriptions/${c.subscriptionId}`})
  const lastDue = lastChargedDues(charges)
  for (const s of subs) {
    if (s.deleted || (s.endsOn && s.endsOn < today)) continue
    for (const r of reminderDates(s,rules)) {
      const kind = rules.find(rule => rule.id === r.id)?.kind
      if (r.from > today || (kind === 'billing' && !billable(s,lastDue.get(s.id)))) continue
      const end = deadlines.get(s.id)
      const benefit = kind === 'benefit' || kind === 'trial'
      const note = benefit ? (end && end > r.date ? `약정 ${end}까지 · 기한 초과`:'일반 요금 전환 확인'):''
      result.push({id:`s${s.id}/${r.id}`,rank:r.date <= today ? 2:benefit ? 4:5,schedule:true,category:r.name,date:r.date,
        target:s.email,detail:`${s.plan.name}${note && ` · ${note}`}`,action:'구독 보기',path:`/subscriptions/${s.id}`})
    }
  }
  return result.sort((a,b) => a.rank-b.rank || (a.date || 'z').localeCompare(b.date || 'z'))
}
