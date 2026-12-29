import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Channel } from '../features/settings/channels'

test('채널을 추가하고 이름을 바꿔도 기존 연락처가 참조하는 ID는 유지된다',async () => {
  const send = createDemo()
  const existing = await send('/channels') as Channel[]
  expect(existing.map(c => c.id)).toEqual(['kakao','open','sms','email','market'])
  const other = await send('/channels',{name:'고객 센터',label:'별명',kind:'text'}) as Channel
  const changed = await send(`/channels/${other.id}`,{...other,name:'상담실'},'PATCH') as Channel
  expect(changed).toMatchObject({ id:other.id, name:'상담실',version:1 })
  await expect(send('/channels',{...other,name:' 상담실 '})).rejects.toMatchObject({code:'DUPLICATE'})
  await expect(send(`/channels/${other.id}`,other,'PATCH')).rejects.toMatchObject({code:'VERSION_CONFLICT'})
})
