// @vitest-environment node
import { expect, test } from 'vitest'
import { createDemo } from './server'
import { send } from '../shared/http/request'
import { vi } from 'vitest'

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
