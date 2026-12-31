import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Help } from '../../shared/ui/Help'
import { SettingsTabs } from './SettingsTabs'
import { type Platform, PlatformIcon, usePlatform } from '../../app/Platform'
import { useSession } from '../../app/Session'
import { ApiError } from '../../shared/http/request'
import { Button } from '../../shared/ui/Button'
import { DataTable, type TableColumn } from '../../shared/ui/DataTable'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { iconHint, readPlatformIcon } from './platformIcon'
import styles from './Platforms.module.css'

export function Platforms() {
  const { platform, options, choose } = usePlatform()
  const { request } = useSession()
  const query = useQueryClient()
  const [edit, setEdit] = useState<Platform>()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('')
  const [iconError, setIconError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [reading, setReading] = useState(false)
  const busy = saving || reading
  const input = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const iconChanged = icon !== (edit?.icon || '')
  const dirty = name !== (edit?.name || '') || iconChanged

  function start(item?: Platform) {
    if (item && item.id === edit?.id) return input.current?.focus()
    setEdit(item)
    setName(item?.name || '')
    setIcon(item?.icon || '')
    setIconError('')
    setNotice('')
    setError('')
    input.current?.focus()
  }

  async function selectIcon(next?:File) {
    if (!next || busy) return
    setReading(true)
    setIconError('')
    setNotice('')
    try {
      const data = await readPlatformIcon(next)
      if (data) setIcon(data)
      else setIconError(iconHint)
    } catch {
      setIconError('이미지를 읽지 못했습니다. 다른 파일을 선택하세요.')
    } finally {
      setReading(false)
    }
  }

  async function save() {
    if (busy) return
    setError('')
    setNotice('')
    if (!name.trim()) return setError('플랫폼 이름을 입력하세요.')
    setSaving(true)
    try {
      const saved = await request<Platform>(edit ? `/platforms/${edit.id}` : '/platforms',
        { name: name.trim(), icon:iconChanged ? icon:undefined }, edit ? 'PATCH' : 'POST')
      await query.invalidateQueries({ queryKey: ['platforms'] })
      start()
      setNotice(`${saved.name} ${edit ? '변경' : '등록'} 완료`)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INVALID_ICON') setIconError(e.message)
      else setError(e instanceof ApiError ? e.message : '목록을 확인하고 다시 시도하세요.')
    } finally {
      setSaving(false)
    }
  }
  const columns:TableColumn<Platform>[] = [
    { header: '플랫폼', min: 130, max: 500, cell: item => <span className={styles.name}>
      <PlatformIcon {...item} /><strong title={item.name}>{item.name}</strong>
    </span> },
    { header: '관리 상태', min: 125, max: 246, align:'center', cell: item => item.id === platform.id
      ? <StatusBadge tone="selected">선택 중</StatusBadge>
      : <Button disabled={busy || dirty} size="small" variant="secondary" aria-label={`${item.name} 전환`} onClick={() => choose(item.id)}>전환</Button> },
  ]
  return (
    <div className={s.page}>
      <SettingsTabs />
      <div className={s.split}>
        <DataTable title={`등록한 플랫폼 ${options.length}개`} heading="hidden" description={`등록한 플랫폼 ${options.length}개`} rows={options}
          rowAction={item => ({label:`${item.name} 수정`,title:item.name,onClick:() => start(item),disabled:busy || (dirty && item.id !== edit?.id)})}
          rowState={item => item.id === platform.id ? 'selected' : undefined}
          columns={columns} cardColumns={columns} />
        <form className={s.panel} onSubmit={event => { event.preventDefault(); void save() }}>
          <h2>{edit ? '플랫폼 수정' : '플랫폼 추가'}</h2>
          <TextField ref={input} label="플랫폼 이름" required maxLength={80} value={name} error={error}
            placeholder="예) OpenAI" disabled={busy} help={edit ? '이름을 바꿔도 연결된 계정과 구독은 유지됩니다.' : '이름만 입력하면 바로 계정을 등록할 수 있습니다.'}
            onChange={event => { setName(event.currentTarget.value); setError(''); setNotice('') }} />
          <div className={styles.icon}>
            <div className={s.actions}>
              <PlatformIcon id={edit?.id || ''} name={name} icon={icon} preview />
              <Help label="플랫폼 아이콘">{iconHint}</Help>
              <input type="file" ref={file} hidden aria-label="플랫폼 아이콘 파일" accept="image/png,image/jpeg" disabled={busy}
                onChange={e => { void selectIcon(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
              <Button variant="secondary" size="small" disabled={busy} loading={reading} onClick={() => file.current?.click()}>
                {icon ? '아이콘 변경':'아이콘 선택'}
              </Button>
              {icon && <Button variant="soft" size="small" disabled={busy} aria-label="아이콘 제거"
                onClick={() => { setIcon(''); setIconError('') }}>제거</Button>}
            </div>
            {iconError && <p className={s.error} role="alert">{iconError}</p>}
          </div>
          <div className={s.actions}>
            {(edit || dirty) && <Button variant="secondary" disabled={busy} onClick={() => start()}>취소</Button>}
            <Button type="submit" loading={saving} disabled={busy}>{edit ? '변경 저장' : '플랫폼 추가'}</Button>
          </div>
          {notice && <p className={s.success} role="status">{notice}</p>}
        </form>
      </div>
    </div>
  )
}
