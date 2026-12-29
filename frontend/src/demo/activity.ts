import type { Activity } from '../features/settings/Activity'

export function createActivity(accounts: { id: string; platformId: string }[]) {
  const events: Activity[] = []
  function record(platformId:string, target:string, item:string, action:string) {
    events.unshift({ id:crypto.randomUUID(), time:new Date().toISOString(), actor:'운영자', platformId, target, item, action })
  }
  const now = Date.now()
  accounts.forEach((a, i) => {
    record(a.platformId,a.id,'관리 계정','등록')
    events[0].time = new Date(now - (accounts.length-i)*7200000).toISOString()
  })
  for (const [id,item,action,minutes] of [
    ['2','계정 이름','복사',80], ['1','프로필','배치',63], ['4','관리 계정','수정',32],
    ['archive-0','관리 계정','보관',15], ['3','관리 계정','조회',5],
  ] as const) {
    record('google',id,item,action)
    events[0].time = new Date(now - minutes*60000).toISOString()
  }
  return { events, record }
}
