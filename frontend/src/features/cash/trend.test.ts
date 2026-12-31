import {expect,test} from 'vitest'
import {trend} from './trend'

const data = {
  month:'2024-02',today:'2024-02-16',
  ledger:[
    {date:'2024-01-31',type:'입금',value:3200},
    {date:'2024-02-01',type:'입금',value:1700},
    {date:'2024-02-11',type:'입금',value:1400},
    {date:'2024-02-12',type:'입금',value:8800},
    {date:'2024-02-12',type:'환불',value:-200},
    {date:'2024-02-13',type:'구독비',value:-4000},
    {date:'2024-02-19',type:'입금',value:3000},
  ],
  unconfirmed:[{date:'2024-02-14'}],
} as const

test('월요일 기준으로 월 양쪽의 부분 주와 윤일을 포함하며 정산 월 밖의 입금은 제외한다',() => {
  const month = trend(data,'월','입금')
  expect(month.bars.map(b => [b.first,b.last,b.value])).toEqual([
    ['2024-02-01','2024-02-04',1700],['2024-02-05','2024-02-11',1400],['2024-02-12','2024-02-18',8800],
    ['2024-02-19','2024-02-25',0],['2024-02-26','2024-02-29',0],
  ])
  expect(month.total).toBe(11900)
  expect(month.average).toBeCloseTo(11900/3)
  const year = trend(data,'년','입금')
  expect(year.bars).toHaveLength(12)
  expect(year.bars[1].value).toBe(month.total)
  expect(year.total).toBe(15100)
})

test('현재 달은 오늘, 과거 달은 마지막 주에서 시작하고 이전 주로 이동한다',() => {
  const week = trend(data,'주','입금')
  expect(week.bars[0].first).toBe('2024-02-12')
  expect(week.bars[5].future).toBe(true)
  expect(week.average).toBe(8800/5)
  expect(trend(data,'주','입금',week.week-1).total).toBe(1400)
  const past = trend({...data,today:'2024-03-01'},'주','입금')
  expect(past.bars.at(-1)?.last).toBe('2024-02-29')
  expect(past.total).toBe(0)
})

test('환불과 구독비는 양수로 나타내고 미확정 청구와 미래 기간은 실적에 섞지 않는다',() => {
  expect(trend(data,'주','환불')).toMatchObject({total:200,pending:0})
  expect(trend(data,'주','구독비')).toMatchObject({total:4000,pending:1})
  const future = trend({...data,month:'2024-03'},'월','입금')
  expect(future.average).toBe(0)
  expect(future.bars.every(b=>b.future)).toBe(true)
})
