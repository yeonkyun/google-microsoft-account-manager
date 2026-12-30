// @vitest-environment node
import { expect, test } from 'vitest'
import { createDemo } from './server'
import { send } from '../shared/http/request'
import { vi } from 'vitest'
import type { Subscription } from '../features/subscriptions/model'

test('영구 삭제 이후 해당 계정의 증빙을 다시 열거나 올릴 수 없다',async () => {
  const api = createDemo()
  const path = '/subscriptions/11/files'
  const subscription = (await api('/subscriptions?platformId=google') as Subscription[])[10]
  expect(subscription.id).toBe('11')
  const data = new FormData()
  data.set('file',new File(['%PDF-1.6\n예시'],'demo.pdf',{type:'application/pdf'}))
  const file = await api(path,data) as {id:string}
  await api('/subscriptions/11',{...subscription,planVersion:subscription.plan.version,endsOn:subscription.start},'PATCH')
  await api('/accounts/11/archive',{version:0})
  await api('/session/confirm',{action:'erase',target:'11'})
  await api('/accounts/11/erase',{version:1})
  await expect(api(`${path}/${file.id}/preview`)).rejects.toMatchObject({status:404})
  await expect(api(path,data)).rejects.toMatchObject({status:404})
})

test('첨부 파일은 해당 구독에서만 찾고 파일명과 원문은 열람 로그에서 제외한다', async () => {
  const transport = createDemo()
  const data = new FormData()
  const raw = '%PDF-1.6\n가상 내용'
  const path = '/subscriptions/1/files'
  data.set('file',new File([raw],'test.pdf',{ type:'application/pdf' }))
  const file = await transport(path,data) as { id:string }
  expect((await transport(`${path}/${file.id}/preview`) as Blob).size).toBe(new Blob([raw]).size)
  expect(await transport('/subscriptions/2/files')).toEqual([])
  await expect(transport(`/subscriptions/2/files/${file.id}/download`)).rejects.toMatchObject({ status:404 })
  const entries = await transport('/activity?platformId=google')
  expect(JSON.stringify(entries)).not.toMatch(/test.pdf|가상 내용/)
  data.set('file',new File(['not a pdf'],'test.pdf',{ type:'application/pdf' }))
  await expect(transport(path,data)).rejects.toMatchObject({ status:400 })
})

test('업로드에 multipart 경계를 브라우저가 지정하며 내려받은 파일을 Blob으로 반환한다', async () => {
  const data = new FormData()
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({token:'demo'}))
    .mockResolvedValueOnce(Response.json({id:'1'})).mockResolvedValueOnce(new Response('file',{headers:{'Content-Type':'image/png'}}))
  vi.stubGlobal('fetch',fetch)
  try {
    await send('/subscriptions/1/files',data)
    expect(fetch.mock.calls[1][1].body).toBe(data)
    expect(fetch.mock.calls[1][1].headers.has('Content-Type')).toBe(false)
    expect((await send('/subscriptions/1/files/1/download') as Blob).size).toBe(4)
  } finally { vi.unstubAllGlobals() }
})
