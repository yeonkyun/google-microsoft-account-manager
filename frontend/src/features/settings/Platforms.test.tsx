import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createDemo } from '../../demo/server'
import { Demo } from '../../stories/Demo'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('이름으로 플랫폼을 추가하고 중복을 거부하며 이름 변경 후에도 ID를 유지한다', async () => {
  render(<Demo path="/settings/platforms" />)
  const input = await screen.findByRole('textbox', { name: /플랫폼 이름/ })
  const save = () => fireEvent.click(screen.getByRole('button', { name: '플랫폼 추가' }))
  fireEvent.change(input, { target: { value: ' gOogle ' } })
  save()
  expect((await screen.findByRole('alert')).textContent).toContain('이미 등록')
  fireEvent.change(input, { target: { value: 'Acme' } })
  save()
  const row = await screen.findByRole('row', { name: /Acme/ })
  fireEvent.click(within(row).getByRole('button', { name: /수정/ }))
  fireEvent.change(input, { target: { value: 'Acme Korea' } })
  fireEvent.click(within(row).getByRole('button', { name: /수정/ }))
  expect((input as HTMLInputElement).value).toBe('Acme Korea')
  expect(document.activeElement).toBe(input)
  expect((screen.getByRole('button', { name: 'Google 수정' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
  expect(await screen.findByRole('row', { name: /Acme Korea/ })).toBe(row)
  fireEvent.change(input, { target: { value: '임시' } })
  fireEvent.click(screen.getByRole('button', { name: '취소' }))
  expect((input as HTMLInputElement).value).toBe('')
  expect((screen.getByRole('button', { name: 'Google 수정' }) as HTMLButtonElement).disabled).toBe(false)
})

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const icon = `data:image/png;base64,${png}`

test('선택한 아이콘만 미리 보고 등록하며 잘못된 파일과 취소는 기존 아이콘을 바꾸지 않는다',async () => {
  vi.stubGlobal('Image',class { naturalWidth = 1; naturalHeight = 1; async decode() {} })
  render(<Demo path="/settings/platforms" />)
  const field = await screen.findByLabelText('플랫폼 아이콘 파일')
  const choose = (body:Uint8Array<ArrayBuffer>) => fireEvent.change(field,{target:{
    files:[new File([body],'icon.png',{type:'image/png'})],
  }})
  const name = screen.getByRole('textbox',{name:/플랫폼 이름/})
  fireEvent.change(name,{target:{value:'Orbit Music'}})
  choose(Uint8Array.from(atob(png),c => c.charCodeAt(0)))
  expect((await screen.findByAltText('플랫폼 아이콘 미리보기')).getAttribute('src')).toBe(icon)
  fireEvent.click(screen.getByRole('button',{name:'플랫폼 추가'}))
  const edit = await screen.findByRole('button',{name:'Orbit Music 수정'})
  const row = screen.getByRole('row',{name:/Orbit Music/})
  expect(row.querySelector('img')?.getAttribute('src')).toBe(icon)
  fireEvent.click(edit)
  choose(new Uint8Array(1024*1024+1))
  expect((await screen.findByRole('alert')).textContent).toContain('1 MB')
  expect(screen.getByAltText('플랫폼 아이콘 미리보기').getAttribute('src')).toBe(icon)
  fireEvent.click(screen.getByRole('button',{name:'아이콘 제거'}))
  expect(screen.queryByAltText('플랫폼 아이콘 미리보기')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'취소'}))
  fireEvent.click(edit)
  expect(screen.getByAltText('플랫폼 아이콘 미리보기').getAttribute('src')).toBe(icon)
  fireEvent.click(screen.getByRole('button',{name:'아이콘 제거'}))
  fireEvent.click(screen.getByRole('button',{name:'변경 저장'}))
  await screen.findByText('Orbit Music 변경 완료')
  expect(row.querySelector('td:first-child img')).toBeNull()
})

test('체험 API에서 외부 URL과 SVG를 차단하고 이름만 수정하면 아이콘을 보존한다',async () => {
  const send = createDemo()
  for (const invalid of ['https://example.invalid/icon.png','data:image/svg+xml;base64,PHN2Zy8+']) {
    await expect(send('/platforms',{name:'Music',icon:invalid})).rejects.toMatchObject({code:'INVALID_ICON'})
  }
  await send('/platforms/microsoft',{name:'Microsoft',icon},'PATCH')
  await send('/platforms/microsoft',{name:'MS'},'PATCH')
  expect(await send('/platforms')).toContainEqual({id:'microsoft',name:'MS',icon})
})

test('아이콘을 하나씩 끌어 놓고 검증 중에는 다른 파일과 저장을 막는다',async () => {
  let finish!:() => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  vi.stubGlobal('Image',class { naturalWidth = 20; naturalHeight = 20; decode = () => pending })
  render(<Demo path="/settings/platforms" />)
  const area = await screen.findByRole('group',{name:'플랫폼 아이콘'})
  const file = new File([Uint8Array.from(atob(png),c => c.charCodeAt(0))],'예시.png',{type:'image/png'})
  const drop = (...files:File[]) => fireEvent.drop(area,{dataTransfer:{files}})
  fireEvent.dragOver(area,{dataTransfer:{types:['Files']}})
  expect(area.textContent).toContain('여기에 놓으세요')
  drop(file,file)
  expect(screen.getByRole('alert').textContent).toContain('한 개')
  expect(screen.queryByAltText('플랫폼 아이콘 미리보기')).toBeNull()
  drop(file)
  expect((screen.getByRole('button',{name:'플랫폼 추가'}) as HTMLButtonElement).disabled).toBe(true)
  drop(new File(['not png'],'잘못된.png',{type:'image/png'}))
  finish()
  expect((await screen.findByAltText('플랫폼 아이콘 미리보기')).getAttribute('src')).toBe(icon)
  expect(area.textContent).toContain('예시.png')
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'아이콘 제거'}))
  expect(area.textContent).not.toContain('예시.png')
})
