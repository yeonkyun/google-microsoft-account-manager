import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Account, Results } from '../features/accounts/model'

test('보관·복원은 묶음을 보존하고 버전, 보관 여부와 재확인을 검사한다', async () => {
  const send = createDemo()
  const id = '30'
  const path = `/accounts/${id}`
  const archive = `${path}/archive`
  await expect(send(`${path}/erase`, { version:0 })).rejects.toMatchObject({ code:'NOT_ARCHIVED' })
  await send(archive, { version:0 })
  const query = { platformId:'google', query:'orbit.030', page:1, size:10 }
  expect((await send('/accounts/search', query) as Results).items).toEqual([])
  await expect(send(path,{ version:1, email:'other@example.invalid' },'PATCH')).rejects.toMatchObject({ code:'ARCHIVED' })
  await expect(send(`${path}/restore`,{ version:0 })).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await send(`${path}/restore`,{ version:1 })
  expect((await send(path) as Account).positions[0].slot).toBe(10)
  await send(archive, { version:2 })
  await expect(send(`${path}/erase`, { version:3 })).rejects.toMatchObject({ code:'REAUTH_REQUIRED' })
  await send('/session/confirm', { action:'erase', target:id })
  await send(`${path}/erase`, { version:3 })
  await expect(send(path)).rejects.toMatchObject({ code:'ACCOUNT_NOT_FOUND' })
})
