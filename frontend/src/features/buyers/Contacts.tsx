import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingField } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useSave } from '../../app/useSave'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { ChannelDialog } from '../settings/ChannelSettings'
import { useChannels } from '../settings/channels'
import type { Buyer } from './model'

export function LoadingContacts() {
  return <>
    <LoadingField label="연락 채널" /><LoadingField label="연락처" />
    <Button variant="secondary" disabled>채널 추가</Button>
  </>
}

export function ContactFields({help}:{help?:string}) {
  const { data,error,refetch } = useChannels()
  const [selected,select] = useState('')
  const [adding,set] = useState(false)
  const current = data?.find(c => c.id === selected) || data?.[0]
  if (error) return <Retry message="연락 채널을 불러오지 못했습니다." variant="secondary" onClick={() => refetch()}>채널 다시 불러오기</Retry>
  if (!data) return <LoadingContacts />
  return <>
    <SelectField label="연락 채널" help={help} name="channelId" value={current?.id} onChange={e => select(e.target.value)}>
      {data.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </SelectField>
    {current && <TextField label={current.label} type={current.kind} key={current.id} name="value" required maxLength={150} />}
    <Button variant="secondary" onClick={() => set(true)}>채널 추가</Button>
    {adding && createPortal(<ChannelDialog close={saved => { set(false); if (saved) select(saved.id) }} />,document.body)}
  </>
}

export function ProfileDialog({buyer,contact,close}:{buyer:Buyer; contact:boolean; close:() => void}) {
  const {save,error,busy} = useSave()
  const [version] = useState(buyer.version)
  async function submit(form:HTMLFormElement) {
    const values = Object.fromEntries(new FormData(form))
    if (await save(`/buyers/${buyer.id}/profile`,{version,...(contact ? {contact:values}:values)},'PATCH')) close()
  }
  return <Dialog title={contact ? '연락처 추가':'입금자명과 메모 수정'} close={close} busy={busy}>
    <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      {contact ? <ContactFields help="추가한 연락처는 직접 지정할 때만 기본 연락처로 바뀝니다." /> : <>
        <TextField label="입금자명" name="payer" defaultValue={buyer.payer} maxLength={80} required
          help="이미 확인한 입금 내역의 이름은 유지됩니다." />
        <label className={s.page}>메모<textarea name="memo" rows={4} maxLength={1000} defaultValue={buyer.memo} /></label>
      </>}
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <DialogActions><Button type="submit" loading={busy}>{contact ? '연락처 저장':'변경 저장'}</Button></DialogActions>
    </form>
  </Dialog>
}
