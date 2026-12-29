const koreanDay = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Seoul' })
const koreanTime = new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', hour12:false, hour:'2-digit', minute:'2-digit' })

export function day(date = new Date()) {
  return koreanDay.format(date)
}

export function timestamp(iso: string) {
  const date = new Date(iso)
  return `${day(date)} ${koreanTime.format(date)}`
}
