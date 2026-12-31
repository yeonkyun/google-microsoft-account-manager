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
  // Date.UTC는 1~99년을 1900년대로 해석하므로 원래 연도에서 월만 이동한다.
  const end = new Date(date)
  end.setUTCMonth(value.getUTCMonth()+months+1,0)
  end.setUTCDate(Math.min(value.getUTCDate(), end.getUTCDate()))
  return end.toISOString().slice(0,10)
}
