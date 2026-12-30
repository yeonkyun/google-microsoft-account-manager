import type {Account} from '../features/accounts/model'
import {statuses} from '../features/accounts/model'
import {type Buyer,currentTerms} from '../features/buyers/model'
import type {Charge} from '../features/cash/costs'
import {monthly} from '../features/cash/monthly'
import {shareLabel} from '../features/subscriptions/calendar'
import {type Subscription,planName} from '../features/subscriptions/model'
import {day} from '../shared/dates'
import {ApiError} from '../shared/http/request'
import {type ExportRequest,type Sheet,lists} from '../shared/spreadsheet'

export function exportRows(input:ExportRequest,confirmed:string,accounts:Account[],subs:Subscription[],buyers:Buyer[],charges:Charge[]):Sheet {
  const {platformId,kind,columns,ids,month} = input
  if (confirmed !== `export/${platformId}/${kind}`) throw new ApiError('CONFIRM_REQUIRED','다시 본인을 확인하세요.',403)
  const invalid = new ApiError('INVALID_RANGE','선택한 행과 열을 다시 확인하세요.',400)
  if (!Object.hasOwn(lists,kind) || !Array.isArray(columns) || !Array.isArray(ids) ||
    !ids.length || new Set(ids).size !== ids.length || !columns.length || new Set(columns).size !== columns.length) throw invalid
  const indexes = columns.map(c => lists[kind].indexOf(c))
  if (indexes.some(i => i < 0)) throw invalid
  const records = new Map<string,Sheet[number]>()
  const match = (r:{platformId:string}) => r.platformId === platformId
  if (kind === 'accounts') {
    for (const a of accounts.filter(match)) if (!a.archivedAt) records.set(a.id,[
      a.email,a.name || '',statuses[a.accountStatus],a.positions.map(p => p.name).join(' · '),
      a.plans.map(p => p.name).join(' · '),a.country || '',a.allowNew ? '허용':'중지',a.recoveryEmail || '',a.phone || '',a.memo || '',
    ])
  } else if (kind === 'subscriptions') {
    const today = day()
    for (const s of subs.filter(match)) records.set(s.id,[s.email,planName(s.plan),s.start,s.cycle === 12 ? '연간':'월간',
      s.nextBill,s.paidThrough,s.benefitEnd,s.plan.currency,s.cost,shareLabel(s,today)])
  } else if (kind === 'buyers') {
    for (const b of buyers.filter(match)) {
      const terms = currentTerms(b)
      records.set(b.id,[b.number,b.contacts[0].channel,b.contacts[0].value,b.payer,
        b.seats.filter(m => m.status !== 'released').map(m => m.email).join(' · '),
        terms.map(t => t.name).join(' · '),terms[0]?.end || '',b.memo])
    }
  } else {
    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw invalid
    const {rows} = monthly(month,buyers.filter(match),subs.filter(match),charges.filter(match),[])
    for (const r of rows) records.set(r.id,[r.date,r.type,r.target,r.value,r.status])
  }
  return [columns,...ids.map(id => {
    const row = records.get(id)
    if (!row) throw invalid
    return indexes.map(i => row[i])
  })]
}
