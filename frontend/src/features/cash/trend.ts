import {shiftDay,shiftMonth} from '../../shared/dates'
import type {Transaction} from './monthly'

export type Period = '주'|'월'|'년'
export type Ledger = {
  month:string
  today:string
  ledger:readonly Pick<Transaction,'date'|'type'|'value'>[]
  unconfirmed:readonly {date:string}[]
}

// 한 달의 첫 주와 마지막 주는 다른 달의 거래를 포함하지 않는다.
export function trend({month,today,ledger,unconfirmed}:Ledger,period:Period,type:Transaction['type'],selected?:number) {
  const start = `${month}-01`
  const end = shiftDay(shiftMonth(start,1),-1)
  const weeks = []
  for (let first = start;first<=end;) {
    const sunday = shiftDay(first,(7-new Date(first).getUTCDay())%7)
    weeks.push({first,last:sunday.startsWith(month) ? sunday:end,label:`${weeks.length+1}주`})
    first = shiftDay(sunday,1)
  }
  const latest = Math.max(0,weeks.filter(w => w.first<=today).length-1)
  const week = selected ?? latest
  const span = weeks[week]
  const ranges = period === '월' ? weeks : period === '년' ? Array.from({length:12},(_,i) => {
    const first = shiftMonth(`${month.slice(0,4)}-01-01`,i)
    return {first,last:shiftDay(shiftMonth(first,1),-1),label:String(i+1)}
  }) : Array.from({length:Number(span.last.slice(-2))-Number(span.first.slice(-2))+1},(_,i) => {
    const first = shiftDay(span.first,i)
    return {first,last:first,label:'일월화수목금토'[new Date(first).getUTCDay()]}
  })
  const bars = ranges.map(r => ({...r,future:r.first>today,value:0,pending:0}))
  const on = (date:string) => date<=today && bars.find(b => b.first<=date && date<=b.last)
  for (const row of ledger) {
    if (row.type !== type) continue
    const bar = on(row.date)
    if (bar) bar.value += Math.abs(row.value)
  }
  if (type === '구독비') for (const row of unconfirmed) {
    const bar = on(row.date)
    if (bar) bar.pending++
  }
  const total = bars.reduce((sum,b) => sum+b.value,0)
  const pending = bars.reduce((sum,b) => sum+b.pending,0)
  const elapsed = bars.filter(b => !b.future).length
  return {bars,week,latest,total,pending,elapsed,average:elapsed ? total/elapsed : 0}
}
