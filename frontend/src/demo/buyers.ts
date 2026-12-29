import type { Buyer, BuyerRecord } from '../features/buyers/model'
import type { Family } from '../features/groups/model'
import type { Subscription } from '../features/subscriptions/model'
import type { Channel } from '../features/settings/channels'
import { day } from '../shared/dates'

export function createBuyers(groups:Family[],subs:Subscription[]) {
  const labels = ['재윤','하늘','다솔','하늘','지우','한별','나래','새봄','가을','호수','해솔','푸름','도담','수빈','여름','보라','윤슬','마루','유리','하루','우주']
  const records:BuyerRecord[] = []
  for (const group of groups) {
    const shared = subs.filter(s => group.subscriptionIds.includes(s.id))
    if (!shared.length) continue
    for (const m of group.members) {
      const n = Number(m.id)
      const number = String(n === 2 ? 127 : n === 4 ? 381 : 410+n).padStart(5,'0')
      const id = `buyer-${number}`
      m.buyerId = id
      const payer = n === 2 ? '이서진':n === 4 ? '김지우':`입금자 ${n}`
      const contacts = [{id:'1',channelId:n%2 ? 'market':'open',value:labels[n-1] || m.label}]
      m.label = contacts[0].value
      if (n === 2) contacts.push({id:'2',channelId:'market',value:'파랑'})
      const terms = (n === 2 ? shared:shared.slice(0,1)).map(s => ({
        id:`${id}-${s.id}`,orderId:id,memberId:m.id,subscriptionId:s.id,name:s.plan.name,
        start:s.start,end:s.paidThrough,amount:s.plan.monthlyWon,monthlyWon:s.plan.monthlyWon,
      }))
      const date = terms.map(t => t.start).sort()[0]
      const amount = terms.reduce((v,t) => v+t.amount,0)
      records.push({id,number,version:0,platformId:group.platformId,payer,contacts,terms,
        payments:n%6 ? [{ id,orderId:id,amount,payer,date,memo:'' }] : [],
        memo:n === 2 ? '연장 안내는 오픈채팅 우선':'',
        events:[{ time:`${date || day()}T10:00:00+09:00`, title:'구매자 등록' }],
      })
    }
  }
  return records.sort((a,b) => a.number.localeCompare(b.number))
}

export function projectBuyers(records:BuyerRecord[],groups:Family[],channels:Channel[],platformId:string|null):Buyer[] {
  const seats = groups.flatMap(g => g.members.filter(m => m.buyerId).map(m => ({...m,group:g.name,groupId:g.id})))
  return structuredClone(records.filter(b => b.platformId === platformId).map(b => ({
    ...b, contacts:b.contacts.map(c => ({ ...c,channel:channels.find(ch => ch.id === c.channelId)?.name || '기타' })),
    seats:seats.filter(m => m.buyerId === b.id),
  })))
}
