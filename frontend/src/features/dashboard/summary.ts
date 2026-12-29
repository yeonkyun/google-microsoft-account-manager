import {day,shiftDay} from '../../shared/dates'
import {candidates} from '../buyers/quote'
import type {Group} from '../groups/model'
import {planName,type Plan} from '../subscriptions/model'

export function capacity(groups:Group[],catalog:Plan[],date=day()) {
  const counted = new Map<string,number>()
  const unknown = new Set<string>()
  const plans = []
  for (const plan of catalog) {
    if (plan.workspace || plan.mode === 'none') continue
    const available = new Map<string,number>()
    for (const c of candidates(groups,plan.id,date,1)) {
      if (c.count) {
        counted.set(c.group.id,c.count)
        available.set(c.group.id,c.count)
      } else if (['정원 확인 필요','제공 조건 확인','제공 기한 확인'].includes(c.reason)) unknown.add(c.group.id)
    }
    if (available.size) plans.push({id:plan.id,name:planName(plan),groups:available.size,
      count:[...available.values()].reduce((n,c) => n+c,0)})
  }
  for (const id of counted.keys()) unknown.delete(id)
  return {count:[...counted.values()].reduce((n,c) => n+c,0),groups:counted.size,unknown:unknown.size,plans}
}

export function buckets(dates:string[],days:number,today=day()) {
  const width = Math.ceil((days+1)/8)
  return Array.from({length:Math.ceil((days+1)/width)},(_,i) => {
    const start = shiftDay(today,width*i)
    const end = shiftDay(today,Math.min(days,width*(i+1)-1))
    return {start,end,count:dates.filter(d => d >= start && d <= end).length}
  })
}
