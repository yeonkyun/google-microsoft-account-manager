const koreanDay = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Seoul' })
const koreanTime = new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', hourCycle:'h23', hour:'2-digit', minute:'2-digit', second:'2-digit' })

export function day(date = new Date()) {
  return koreanDay.format(date)
}

export function timestamp(iso: string, precision:'minute'|'second' = 'minute') {
  const date = new Date(iso)
  const time = koreanTime.format(date)
  return `${day(date)} ${precision === 'second' ? time : time.slice(0,5)}`
}

export function shiftDay(date:string, days:number) {
  const value = new Date(date)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0,10)
}

export function shiftMonth(date:string, months:number) {
  const value = new Date(date)
  const end = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth()+months+1, 0))
  end.setUTCDate(Math.min(value.getUTCDate(), end.getUTCDate()))
  return end.toISOString().slice(0,10)
}
