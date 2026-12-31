import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { SettingsTabs } from './SettingsTabs'
import { type Platform, usePlatform } from '../../app/Platform'
import { useSession } from '../../app/Session'
import { ApiError } from '../../shared/http/request'
import { Button } from '../../shared/ui/Button'
import { DataTable, type TableColumn } from '../../shared/ui/DataTable'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'

export function Platforms() {
  const { platform, options, choose } = usePlatform()
  const { request } = useSession()
  const query = useQueryClient()
  const [edit, setEdit] = useState<Platform>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const dirty = name !== (edit?.name || '')

  function start(item?: Platform) {
    if (item && item.id === edit?.id) return input.current?.focus()
    setEdit(item)
    setName(item?.name || '')
    setNotice('')
    setError('')
    input.current?.focus()
  }

  async function save() {
    setError('')
    setNotice('')
    if (!name.trim()) return setError('플랫폼 이름을 입력하세요.')
    setBusy(true)
    try {
      const saved = await request<Platform>(edit ? `/platforms/${edit.id}` : '/platforms',
        { name: name.trim() }, edit ? 'PATCH' : 'POST')
      await query.invalidateQueries({ queryKey: ['platforms'] })
      start()
      setNotice(`${saved.name} ${edit ? '변경' : '등록'} 완료`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '목록을 확인하고 다시 시도하세요.')
    } finally {
      setBusy(false)
    }
  }
  const columns:TableColumn<Platform>[] = [
    { header: '플랫폼', min: 130, max: 500, cell: item => <strong title={item.name}>{item.name}</strong> },
    { header: '관리 상태', min: 125, max: 246, align:'center', cell: item => item.id === platform.id
      ? <StatusBadge tone="selected">선택 중</StatusBadge>
      : <Button disabled={busy || dirty} size="small" variant="secondary" aria-label={`${item.name} 전환`} onClick={() => choose(item.id)}>전환</Button> },
  ]
  return (
    <div className={s.page}>
      <SettingsTabs description={`${options.length}개 플랫폼 중 관리할 서비스를 선택하세요.`} />
      <div className={s.split}>
        <DataTable title={`등록한 플랫폼 ${options.length}개`} heading="hidden" rows={options}
          rowAction={item => ({label:`${item.name} 이름 수정`,title:item.name,onClick:() => start(item),disabled:busy || (dirty && item.id !== edit?.id)})}
          rowState={item => item.id === platform.id ? 'selected' : undefined}
          columns={columns} cardColumns={columns} />
        <form className={s.panel} onSubmit={event => { event.preventDefault(); void save() }}>
          <h2>{edit ? '플랫폼 이름 수정' : '플랫폼 추가'}</h2>
          <TextField ref={input} label="플랫폼 이름" required maxLength={80} value={name} error={error}
            placeholder="예) OpenAI" disabled={busy} hint={edit ? '이름을 바꿔도 연결된 계정과 구독은 유지됩니다.' : '이름만 입력하면 바로 계정을 등록할 수 있습니다.'}
            onChange={event => { setName(event.currentTarget.value); setError(''); setNotice('') }} />
          <div className={s.actions}>
            {(edit || dirty) && <Button variant="secondary" disabled={busy} onClick={() => start()}>취소</Button>}
            <Button type="submit" loading={busy}>{edit ? '변경 저장' : '플랫폼 추가'}</Button>
          </div>
          {notice && <p className={s.success} role="status">{notice}</p>}
        </form>
      </div>
    </div>
  )
}
