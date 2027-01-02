import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingStatus, Skeleton } from '../../shared/ui/Skeleton'
import { useId, useState } from 'react'
import { Link } from '../../app/links'
import { useSave } from '../../app/useSave'
import { useCollection } from '../../app/useCollection'
import type { Buyer } from '../buyers/model'
import { day, timestamp } from '../../shared/dates'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { planName } from '../subscriptions/model'
import { type Group, invitations, type Member, occupied, shares, unlinkedGroups, usedAddress } from './model'

function AddressCheck({buyerId,address}:{buyerId:string;address:string}) {
  const {data,error,refetch} = useCollection<Buyer>('/buyers')
  const groups = useCollection<Group>('/groups')
  if (error) return <Retry message="구매자 정보를 불러오지 못했습니다." variant="secondary" onClick={() => refetch()}>구매자 다시 확인</Retry>
  if (groups.error) return <Retry message="그룹 목록을 불러오지 못했습니다." variant="secondary" onClick={() => groups.refetch()}>그룹 다시 확인</Retry>
  if (!data || !groups.data) return <><LoadingStatus>기존 초대 이메일 확인 중</LoadingStatus><Skeleton width="65%" /></>
  const matches = data.filter(b => b.id !== buyerId && b.seats.some(m => usedAddress(m,address)))
  const manual = unlinkedGroups(groups.data,address)
  if (!matches.length && !manual.length) return null
  return <div className={s.note}>
    {matches.length > 0 && <p>같은 주소를 사용한 구매자 {matches.map(b => b.number).join(', ')}</p>}
    {manual.length > 0 && <p>같은 주소를 직접 등록한 그룹 {manual.join(', ')}</p>}
    <label className={s.check}>{matches.length ? '다른 구매자의 기록과 대조했습니다.':'가족 명단과 대조했습니다.'}
      <input key={address} type="checkbox" required name="confirmedAddress" value={address} />
    </label>
  </div>
}

export function MemberDialog({ group, member, close, initial }: {
  group:Group; member?:Member; close:() => void; initial?:Member['status']
}) {
  const formId = useId()
  const editable = member?.status !== 'released'
  const [status,set] = useState<Member['status']>(initial || member?.status || 'ready')
  const [email,change] = useState(member?.email || '')
  const [version] = useState(group.version)
  const { save, busy, error,clear } = useSave()
  const address = email.trim().toLowerCase()
  const changed = member?.email && member.email !== email.trim()
  const individual = group.subscriptions.filter(sub => sub.plan.mode === 'member')
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    const access = Object.fromEntries(individual.map(sub => [sub.id,data.get(`access-${sub.id}`)]))
    const result = await save(`/groups/${group.id}/members`, {
      version, id:member?.id, label:data.get('label'), status, email, access, sentOn:data.get('sentOn'),
      confirmedAddress:data.get('confirmedAddress'),
      returned:data.has('returned'), sent:data.has('sent'), reason:data.get('reason'), confirmation:data.get('confirmation'),
    })
    if (result) close()
  }
  return <Dialog title={member ? `${member.label} (자리 ${member.slot})`:'구성원 기록'} busy={busy} close={close}>
    <p className={s.muted}>외부에서 직접 처리한 결과를 기록합니다. 저장해도 초대 메일은 발송되지 않습니다.</p>
    {editable && <form id={formId} className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <TextField label="표시 이름" name="label" required maxLength={80} defaultValue={member?.label} />
      <TextField label="초대 이메일" type="email" value={email} onChange={e => {change(e.target.value); clear()}}
        required={!!member?.email || !['ready','released'].includes(status)} />
      {member?.buyerId && address && member.email.toLowerCase() !== address &&
        <AddressCheck buyerId={member.buyerId} address={address} />}
      {changed && <>
        <p className={s.note}>기존 주소 {member.email}의 외부 변경 결과와 중복 점유 여부를 확인하세요.</p>
        <TextField label="변경 사유" name="reason" required />
        <TextField label="확인 내용" name="confirmation" required />
      </>}
      <SelectField label="초대 상태" value={status} onChange={e => set(e.target.value as Member['status'])}>
        {Object.entries(invitations).map(([key,name]) => (member || key !== 'released') &&
          <option key={key} value={key}>{name}</option>)}
      </SelectField>
      {status === 'sent' && <TextField label="실제 초대 발송일" name="sentOn" required type="date" max={day()}
        defaultValue={member?.status === 'sent' ? member.events.at(-1)?.sentOn || day() : day()} />}
      {status === 'sent' && member?.buyerId && <label className={s.check}>
        {group.email}에서 이 주소로 직접 발송했습니다.<input key={email} type="checkbox" required name="sent" />
      </label>}
      {status === 'expired' && <p className={s.note}>초대가 만료돼도 자리는 유지됩니다.</p>}
      {status === 'released' && <label className={s.check}>외부에서 자리 반환을 확인했습니다.<input type="checkbox" name="returned" required /></label>}
      {individual.map(sub => <SelectField key={sub.id} label={planName(sub.plan)} name={`access-${sub.id}`}
        defaultValue={member?.access[sub.id] || 'unknown'}>
        {Object.entries(shares).map(([key,name]) => <option value={key} key={key}>{name}</option>)}
      </SelectField>)}
      {error && <Alert className={s.error}>{error.message}</Alert>}
    </form>}
    {!!member?.events.length && <>
      <h2>변경 이력</h2>
      {member.events.slice().reverse().map(event => <div key={event.time}>
        <strong>{invitations[event.status]}</strong> <time dateTime={event.time}>{timestamp(event.time)}</time>
        <p>{event.previous && `${event.previous} → `}{event.email || '이메일 미등록'}</p>
        {event.sentOn && <p>발송일 {event.sentOn}</p>}
        {event.reason && <p className={s.muted}>변경 사유 {event.reason}</p>}
        {event.confirmation && <p className={s.muted}>확인 내용 {event.confirmation}</p>}
      </div>)}
    </>}
    <DialogActions>{editable && <Button form={formId} type="submit" loading={busy}>기록 저장</Button>}</DialogActions>
  </Dialog>
}

export function Members({group}:{group:Group | undefined}) {
  const [selected,select] = useState<Member|'new'>()
  const [history,view] = useState(false)
  const status = (m:Member) => <StatusBadge tone={m.status === 'joined' ? 'success' : 'neutral'}>{invitations[m.status]}</StatusBadge>
  const sharing = (m:Member) => {
    const labels = group?.subscriptions.filter(sub => sub.sharing)
      .map(sub => sub.plan.mode === 'member' ? shares[m.access[sub.id] || 'unknown'] : '그룹 전체')
    if (!labels?.length) return '—'
    return labels.length > 1 && labels.every(label => label === labels[0])
      ? `${labels[0]} (구독 ${labels.length}개)` : labels.join(', ')
  }
  const rows = !group ? [] : history ? group.members.filter(m => m.status === 'released') : occupied(group)
  return <>
    {group && selected && <MemberDialog group={group} member={selected === 'new' ? undefined:selected} close={() => select(undefined)} />}
    <DataTable title={history ? '반환한 자리':'구성원과 배정'} rows={rows} loading={!group} description={group?.email ?? ''}
      rowAction={m => ({label:`${m.label} ${history ? '반환 이력':'관리'}`,onClick:() => select(m)})}
      actions={<div className={s.actions}>
        <Button variant="secondary" disabled={!group} onClick={() => view(!history)}>{history ? '현재 명단':'반환 이력'}</Button>
        {!history && <Button disabled={!group || group.archived} onClick={() => select('new')}>구성원 기록</Button>}
      </div>}
      cardColumns={[
        {header:'자리와 구성원',cell:m => <div className={s.rowLink}>
          {m.buyerId ? <Link to={`/buyers/${m.buyerId}`}><strong>{m.label} (자리 {m.slot})</strong></Link>
            : <strong>{m.label} (자리 {m.slot})</strong>}
          <small>{m.email || '이메일 미등록'}</small>
          <small>공유 {sharing(m)}</small>
        </div>},
        {header:'가입 상태',cell:status},
      ]}
      columns={[
        {header:'자리',min:54,max:94,cell:m => m.slot},
        {header:'구성원',min:100,max:280,cell:m => m.buyerId ? <Link to={`/buyers/${m.buyerId}`}>{m.label}</Link>:m.label},
        {header:'초대 이메일',min:200,max:440,cell:m => m.email || '미등록'},
        {header:'가입 상태',min:134,max:225,cell:status},
        {header:'공유 확인',min:122,max:210,cell:sharing},
      ]} help="초대 만료와 이용 종료는 별도로 기록합니다. 반환을 확인한 자리만 다시 배정합니다." />
  </>
}
