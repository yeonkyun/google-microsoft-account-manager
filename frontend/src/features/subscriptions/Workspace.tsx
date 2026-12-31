import { useState } from 'react'
import { useSave } from '../../app/useSave'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { CopyValue } from '../../shared/ui/CopyValue'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import {Metric,MetricGroup} from '../../shared/ui/MetricGroup'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import type { Subscription } from './model'
import { counts, type Staff } from './seats'

function Editor({row,member,close}:{row:Subscription; member?:Staff; close:() => void}) {
  const {save,error,busy} = useSave()
  const [version] = useState(row.version)
  const [remove,set] = useState(false)
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    if (await save(`/subscriptions/${row.id}/team`,{
      ...Object.fromEntries(data), id:member?.id, version, remove, pending:data.get('status') === 'pending',
    })) close()
  }
  return <Dialog title={member ? `${member.label} 구성원 수정`:'팀원 등록'} close={close} busy={busy}>
    <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <TextField label="이름" name="label" defaultValue={member?.label} required disabled={remove} />
      <TextField label="이메일" name="email" defaultValue={member?.email} type="email" required disabled={remove} />
      <TextField label="역할" name="role" defaultValue={member?.role || '구성원'} required disabled={remove} />
      <SelectField label="가입 상태" name="status" defaultValue={member?.pending === false ? 'joined':'pending'} disabled={remove}>
        <option value="pending">초대 대기</option><option value="joined">가입 완료</option>
      </SelectField>
      <SelectField label="좌석 등급" name="tierId" defaultValue={member?.tierId} disabled={remove}>
        <option value="">미배정</option>
        {row.tiers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </SelectField>
      {member && <label className={s.check}>명단에서 제외<input type="checkbox" checked={remove} onChange={e => set(e.target.checked)} /></label>}
      <p className={s.muted}>실제 팀 명단을 확인한 뒤 기록하세요. 구매 수량과 청구액은 유지됩니다.</p>
      {error && <Alert className={s.error}>{error.message}</Alert>}
      <Button type="submit" loading={busy}>구성원 저장</Button>
    </form>
  </Dialog>
}

export function Workspace({row}:{row:Subscription}) {
  const [edit,select] = useState<Staff|'new'>()
  const {tiers,team=[],plan,workspaceName} = row
  const total = tiers.reduce((n,t) => n+t.count,0)
  const used = team.filter(m => m.tierId).length
  const email = (m:Staff) => <CopyValue value={m.email} label={`${m.label} 이메일`} />
  const status = (m:Staff) => <StatusBadge tone={m.pending ? 'neutral':'success'}>{m.pending ? '초대 대기':'가입 완료'}</StatusBadge>
  const tier = (m:Staff) => tiers.find(t => t.id === m.tierId)?.name || '미배정'
  const provider = (m:Staff) => !m.tierId ? '미점유' : !m.pending ? '점유'
    : plan.pendingSeats === 'send' ? '대기 중 점유' : plan.pendingSeats === 'accept' ? '미점유':'확인 필요'
  const internal = (m:Staff) => !m.tierId ? '배정 없음':m.pending ? '초대분 확보':'사용 중'
  return <>
    {edit && <Editor row={row} member={edit === 'new' ? undefined:edit} close={() => select(undefined)} />}
    <MetricGroup label="등급별 자리" className={s.tiers}>
      <div><Metric label={`${workspaceName} 내부 배정`} value={`${used} / ${total}석`}
        hint={`공급사 차감 ${plan.pendingSeats === 'accept' ? '수락 시':plan.pendingSeats === 'send' ? '발송 시':'확인 필요'}`} /></div>
      {tiers.map(t => {
        const {used,pending,available,provider} = counts(t,team,plan.pendingSeats)
        return <div key={t.id}>
          <Metric label={`${t.name} (${t.count}석)`} value={available === null ? '확인 필요':`내부 잔여 ${available}석`}
            hint={`사용 ${used}, 대기 ${pending}, 공급사 잔여 ${provider ?? '미정'}`} />
        </div>
      })}
    </MetricGroup>
    <DataTable title="구성원과 초대" rows={team}
      rowAction={m => ({label:`${m.label} 수정`,title:`${m.label} (${tier(m)})`,onClick:() => select(m)})}
      actions={<Button onClick={() => select('new')} disabled={row.archived}>팀원 등록</Button>}
      cardColumns={[
        {header:'구성원과 좌석',cell:m => <div className={s.rowLink}>
          <strong>{m.label} ({m.role})</strong>
          {email(m)}
          <small>공급사 {provider(m)}, 내부 {internal(m)}</small>
        </div>},
        {header:'가입 상태와 등급',cell:m => <div className={s.rowMeta}>
          {status(m)}<small className={s.tierName} title={tier(m)}>{tier(m)}</small>
        </div>},
      ]}
      columns={[
        {header:'구성원',min:96,max:200,cell:m => m.label},
        {header:'역할',min:90,max:180,align:'center',cell:m => m.role},
        {header:'이메일',min:210,max:400,cell:email},
        {header:'가입 상태',min:110,max:190,align:'center',cell:status},
        {header:'좌석 등급',min:102,max:192,align:'center',cell:tier},
        {header:'공급사 점유',min:104,max:186,align:'center',cell:provider},
        {header:'내부 배정',min:106,max:186,align:'center',cell:internal},
      ]} help="내부 배정에는 대기 중인 유료 좌석도 포함합니다. 팀 좌석은 구매자 배정 후보에서 제외됩니다." />
  </>
}
