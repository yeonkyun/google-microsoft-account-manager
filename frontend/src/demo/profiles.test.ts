import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Profile } from '../features/accounts/profileModel'

test('한 계정을 두 프로필에 배치하고 중복과 순서 충돌을 거부한다', async () => {
  const send = createDemo()
  const input = { name: 'Mac', kind: 'local', platformId: 'google' }
  const profile = await send('/profiles', input) as Profile
  const path = `/profiles/${profile.id}`
  const batch = { version:0, ids:['1','2'] }
  await send(path, batch, 'PUT')
  await expect(send(path, batch, 'PUT')).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await expect(send(path, { version:1, ids:['1','1'] }, 'PUT')).rejects.toMatchObject({ code:'DUPLICATE' })
  await send(path, { version:1, ids:['2','1'] }, 'PUT')
  await expect(send('/accounts/1')).resolves.toMatchObject({ positions:[{ id:'01', slot:1 },{ id:'local', slot:1 },{ id:profile.id, slot:2 }] })
  await send(path, { version:2, ids:['2'] }, 'PUT')
  await expect(send('/accounts/1')).resolves.toMatchObject({ positions:[{ id:'01' },{ id:'local' }] })
})
