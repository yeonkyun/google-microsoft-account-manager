import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { SettingsTabs } from './SettingsTabs'
import { type Channel, kinds, useChannels } from './channels'

export function ChannelDialog({channel,close}:{channel?:Channel; close:(item?:Channel) => void}) {
  const { save,busy,error } = useSave()
  async function submit(form:HTMLFormElement) {
    const saved = await save<Channel>(channel ? `/channels/${channel.id}`:'/channels',
      { version:channel?.version, ...Object.fromEntries(new FormData(form)) },channel ? 'PATCH':'POST')
    if (saved) close(saved)
  }
  return <Dialog title={channel ? '연락 채널 수정':'연락 채널 추가'} close={() => close()} busy={busy}>
    <form className={s.page} onSubmit={e => { e.preventDefault(); e.stopPropagation(); void submit(e.currentTarget) }}>
      <TextField label="채널 이름" name="name" defaultValue={channel?.name} maxLength={48} required />
      <TextField label="입력 항목" name="label" defaultValue={channel?.label} maxLength={48} required
        hint="구매자 등록 화면에서 사용할 이름입니다. 예를 들어 ‘오픈채팅 닉네임’을 입력합니다." />
      <SelectField label="입력 형식" name="kind" defaultValue={channel?.kind}>
        {Object.entries(kinds).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
      </SelectField>
      <p className={s.muted}>모든 플랫폼에서 함께 사용합니다. 이미 기록한 연락처 값은 유지됩니다.</p>
      {error && <p role="alert" className={s.error}>{error.message}</p>}
      <Button type="submit" loading={busy}>채널 저장</Button>
    </form>
  </Dialog>
}

export function Channels() {
  const {data,error,isPending,refetch} = useChannels()
  const [selected,set] = useState<Channel|'new'>()
  const edit = (c:Channel) => <Button variant="secondary" aria-label={`${c.name} 수정`} onClick={() => set(c)}>수정</Button>
  return <div className={s.page}>
    <SettingsTabs description="구매자 연락 방법과 입력 항목을 설정합니다." />
    <DataTable title="공통 연락 채널" actions={<Button onClick={() => set('new')}>채널 추가</Button>}
      rows={data || []} loading={isPending}
      error={error ? {message:'채널을 불러오지 못했습니다.',retry:() => void refetch()}:undefined}
      cardColumns={[
        {header:'연락 채널과 입력 형식',cell:c => <>
          <strong>{c.name}</strong>
          <span className={s.caption}><span>{c.label}</span><span>· {kinds[c.kind]}</span></span>
        </>},
        {header:'편집',cell:edit},
      ]}
      columns={[
        { header:'채널 이름',min:172,max:440,cell:c => c.name },
        { header:'등록 항목',min:180,max:408,cell:c => c.label },
        { header:'입력 형식',min:106,max:235,cell:c => kinds[c.kind] },
        { header:'동작',min:86,max:118,cell:edit },
      ]} footer="연락용 이메일과 초대 이메일은 따로 관리합니다." />
    {selected && <ChannelDialog channel={selected === 'new' ? undefined:selected} close={() => set(undefined)} />}
  </div>
}
