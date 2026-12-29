import { day, shiftDay } from '../../shared/dates'
import type { Reminder } from '../settings/reminders'
import type { Subscription } from './model'

export const deals = { regular:'일반', trial:'무료 체험', student:'학생 혜택' }

export function through(s: Subscription) {
  if (s.deal !== 'regular' && !s.benefitEnd) return ''
  const limit = [s.maintainUntil, s.paidThrough].sort()[1]
  return [limit,s.endsOn,s.deal === 'regular' ? '' : s.benefitEnd].filter(Boolean).sort()[0] || ''
}

export function reminderDates(s:Subscription,rules:Reminder[]) {
  return rules.filter(r => r.active && s.plan.reminderIds.includes(r.id)).flatMap(r => {
    const date = r.kind === 'billing' ? s.nextBill : r.kind === 'custom' ? s.custom[r.id] :
      (r.kind === 'trial' && s.deal === 'trial') || (r.kind === 'benefit' && s.deal === 'student') ? s.benefitEnd : ''
    if (!date || (s.endsOn && date > s.endsOn)) return []
    return [{ id:r.id, name:r.name, date, from:shiftDay(date,-r.days) }]
  })
}

export function active(s:Subscription, today = day()) {
  return s.start <= today && (!s.endsOn || s.endsOn >= today)
}
