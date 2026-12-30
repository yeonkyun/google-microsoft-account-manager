import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Account } from '../features/accounts/model'
import type { Profile } from '../features/accounts/profileModel'

test('서버와 로컬의 프로필 이름이 겹칠 때만 계정에서 구분하고 원래 이름은 유지한다',async () => {
  const send = createDemo()
  const input = { name:'Test 1', platformId:'google' }
  async function place(kind:Profile['kind']) {
    const profile = await send('/profiles',{...input,kind}) as Profile
    await send(`/profiles/${profile.id}`,{version:0,ids:['121']},'PUT')
    return profile.id
  }
  const server = await place('server')
  await send('/accounts/121',{version:0,accountStatus:'active',checkedProfileId:server},'PATCH')
  await expect(send('/accounts/121')).resolves.toMatchObject({positions:[{name:'Test 1'}]})
  await place('local')
  const names = [{name:'서버 · Test 1'},{name:'로컬 · Test 1'}]
  await expect(send('/accounts/121')).resolves.toMatchObject({positions:names,checkedIn:'서버 · Test 1'})
  await expect(send('/accounts/search',{platformId:'google',query:'',page:1,size:10}))
    .resolves.toMatchObject({profiles:expect.arrayContaining(names.map(p => expect.objectContaining(p)))})
  const list = await send('/profiles?platformId=google') as Profile[]
  expect(list.filter(p => p.name === input.name)).toHaveLength(2)
})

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

test('배치 해제 후 동명 프로필을 추가해도 같은 플랫폼의 이전 확인 기록만 구분한다', async () => {
  const send = createDemo()
  const other = await send('/accounts',{ platformId:'microsoft', email:'other@example.invalid' }) as Account
  for (const [platformId,id] of [['google','121'],['microsoft',other.id]]) {
    const profile = await send('/profiles',{ platformId, kind:'server', name:'공통' }) as Profile
    await send(`/profiles/${profile.id}`,{version:0,ids:[id]},'PUT')
    await send(`/accounts/${id}`,{version:0,accountStatus:'active',checkedProfileId:profile.id},'PATCH')
    await send(`/profiles/${profile.id}`,{version:1,ids:[]},'PUT')
  }
  await send('/profiles',{platformId:'google',kind:'local',name:'공통'})
  await expect(send('/accounts/121')).resolves.toMatchObject({positions:[],checkedIn:'서버 · 공통'})
  await expect(send(`/accounts/${other.id}`)).resolves.toMatchObject({positions:[],checkedIn:'공통'})
})
