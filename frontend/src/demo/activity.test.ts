import { expect, test } from 'vitest'
import { createDemo } from './server'
import type { Activity } from '../features/settings/Activity'

test('상세 조회, 복사와 변경 이력에서 원문과 다른 플랫폼을 제외한다', async () => {
  const send = createDemo()
  const path = '/activity?platformId=google'
  await send('/accounts/1')
  await send('/accounts/1/copy', { field:'email' })
  await send('/accounts/1', { version:0, memo:'비공개 내용' }, 'PATCH')
  await expect(send('/accounts/1', { version:0 }, 'PATCH')).rejects.toMatchObject({ code:'VERSION_CONFLICT' })
  await expect(send('/accounts/1/copy', { field:'비공개 내용' })).rejects.toMatchObject({ code:'INVALID_FIELD' })
  const events = await send(path) as Activity[]
  expect(events.slice(0,3).map(e => e.action)).toEqual(['수정','복사','조회'])
  expect(events[1]).toMatchObject({ target:'1', item:'계정 이메일' })
  expect(JSON.stringify(events)).not.toMatch(/비공개|@/)
  expect(await send('/activity?platformId=microsoft')).toEqual([])
})
