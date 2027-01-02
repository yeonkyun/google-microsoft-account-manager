import { PageNotice, PageTitle } from '../../shared/ui/PageTitle'
import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingField, LoadingHeader, Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform, useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import {Metric,MetricGroup} from '../../shared/ui/MetricGroup'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { AccountPicker } from '../accounts/AccountPicker'
import { planName, type Subscription } from '../subscriptions/model'
import { type Group, matchingGroups, occupied, vacancies } from './model'
import { Members } from './Members'

function GroupDialog({ group:initial,close }: { group?:Group; close:() => void }) {
  const accounts = useCollection<{ id:string;email:string }>('/account-options')
  const subs = useCollection<Subscription>('/subscriptions')
  const { platform } = usePlatform()
  const [group] = useState(initial)
  const [owner,pick] = useState(group?.accountId || '')
  const { save,error,busy } = useSave()
  const navigate = useNavigate()
  const available = subs.data && [
    ...group?.subscriptions || [],
    ...subs.data.filter(s => s.accountId === owner && !s.plan.workspace && s.plan.mode !== 'none' && !group?.subscriptionIds.includes(s.id)),
  ]
  async function submit(form:HTMLFormElement) {
    const data = new FormData(form)
    const result = await save<Group>(group ? `/groups/${group.id}`:'/groups',{
      name:data.get('name'), accountId:owner, platformId:platform.id, version:group?.version,
      capacity:Number(data.get('capacity')), extra:data.get('extra') ? Number(data.get('extra')):null,
      subscriptionIds:data.getAll('subscriptions'),
    },group ? 'PATCH':'POST')
    if (result) { close(); navigate(`/groups/${result.id}`) }
  }
  return <Dialog title={group ? '그룹 수정':'그룹 추가'} close={close} busy={busy}>
    {accounts.error || subs.error ? <>
      <Retry message="계정이나 구독을 불러오지 못했습니다." onClick={() => { void accounts.refetch(); void subs.refetch() }}>다시 시도</Retry>
      <DialogActions />
    </> :
      accounts.isPending || subs.isPending ? <div className={s.page}>
        <LoadingField label="관리 계정" /><LoadingField label="그룹 이름" />
        <div className={s.fields}><LoadingField label="관리자 제외 정원" /><LoadingField label="외부 점유 수" /></div>
        <h2>연결할 구독</h2><Skeleton width="76%" />
        <DialogActions />
      </div> : <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
        <AccountPicker accounts={accounts.data} value={owner} lockedEmail={group?.email} onChange={pick} />
        <TextField label="그룹 이름" name="name" maxLength={80} required defaultValue={group?.name} />
        <div className={s.fields}>
          <TextField label="관리자 제외 정원" name="capacity" type="number" min={1} required defaultValue={group?.capacity ?? 5} />
          <TextField label="외부 점유 수" name="extra" type="number" min={0} defaultValue={group?.extra ?? ''} placeholder="미확인" />
        </div>
        <p className={s.muted}>등록한 자리와 겹치지 않는 외부 구성원과 초대 수를 입력하세요. 없으면 0, 모르면 비워 두세요.</p>
        <h2>연결할 구독</h2>
        {available?.map(row => <label className={s.check} key={row.id}>
          {planName(row.plan)} ({row.sharing ? '공유 중':'공유 꺼짐'})
          <input type="checkbox" name="subscriptions" value={row.id} defaultChecked={group?.subscriptionIds.includes(row.id)} />
        </label>)}
        {!available?.length && <p className={s.muted}>선택한 계정에 공유 가능한 구독이 없습니다.</p>}
        {error && <Alert className={s.error}>{error.message}</Alert>}
        <DialogActions><Button type="submit" disabled={!available || accounts.isPending} loading={busy}>{group ? '변경 저장':'그룹 저장'}</Button></DialogActions>
      </form>}
  </Dialog>
}

export function Groups() {
  const { id } = useParams()
  const { data, error, isPending, refetch } = useCollection<Group>('/groups')
  const [params] = useSearchParams()
  const [view,set] = useView('groups',{ search:'',state:'',plan:'' },params.get('show') === 'open' ? {state:'open'}:undefined)
  const [editing,open] = useState(false)
  const group = data?.find(g => g.id === id)
  const all = data || []
  const items = matchingGroups(all,view)
  const plans = (g:Group) => g.subscriptions.filter(r => r.sharing).map(s => planName(s.plan)).join(', ') || '없음'
  const badge = ({vacancy:v}:typeof items[number]) =>
    <StatusBadge tone={v.count ? 'success':'neutral'}>{v.count ? `후보 ${v.count}석` : v.reason}</StatusBadge>
  if (error) return <PageNotice><Retry message="그룹 목록을 불러오지 못했습니다." onClick={() => refetch()}>그룹 다시 불러오기</Retry></PageNotice>
  if (id && isPending) return <div className={s.page}>
    <LoadingHeader title="가족 그룹 상세" actions={['그룹 목록','계정 상세','그룹 수정']} />
    <MetricGroup label="그룹 자리와 공유" loading>
      {['자리 사용','외부 점유'].map(label => <div key={label}><Metric label={label} value="" loading /></div>)}
    </MetricGroup>
    <Members group={undefined} />
  </div>
  if (id && !group) return <PageNotice><Link to="/groups">그룹 목록으로 돌아가기</Link></PageNotice>
  return <div className={s.page}>
    {editing && <GroupDialog group={group} close={() => open(false)} />}
    {group ? <>
      <div className={s.heading}>
        <div><PageTitle>{group.name}</PageTitle></div>
        <div className={s.actions}>
          <Link className={s.secondary} to="/groups">그룹 목록</Link>
          {!group.archived && <Link className={s.secondary} to={`/accounts/${group.accountId}`}>계정 상세</Link>}
          {!group.deleted && <Button onClick={() => open(true)}>그룹 수정</Button>}
        </div>
      </div>
      <MetricGroup label="그룹 자리와 공유">
        <div><Metric label="자리 사용" hint={vacancies(group).reason} value={`${occupied(group).length} / ${group.capacity}`} /></div>
        <div><Metric label="외부 점유" value={group.extra ?? '미확인'} /></div>
        {group.subscriptions.map(sub => <Link key={sub.id} to={`/subscriptions/${sub.id}`}>
          <Metric label={planName(sub.plan)} value={sub.sharing ? '공유 중':'공유 꺼짐'} />
        </Link>)}
      </MetricGroup>
      <Members group={group} key={group.id} />
    </> : <>
      <div className={s.heading}>
        <HelpHeading title="가족 그룹" level="h1">같은 자리는 한 번만 셉니다.</HelpHeading>
        <Button onClick={() => open(true)}>그룹 추가</Button>
      </div>
      <MetricGroup label="가족 그룹 요약" loading={isPending}>
        <div><Metric label={view.plan || view.state || view.search ? '조회 그룹':'전체 그룹'} value={items.length} unit="개" loading={isPending} /></div>
        <div><Metric label="신규 배정 후보" value={items.reduce((n,g) => n+g.vacancy.count,0)} unit="석" loading={isPending} /></div>
        <div><Metric label="초대 수락 대기" value={items.flatMap(occupied).filter(m => m.status === 'sent').length} unit="명" loading={isPending} /></div>
        <div><Metric label="가입 확인 필요" value={items.flatMap(occupied).filter(m => m.status === 'failed').length} unit="명" loading={isPending} /></div>
      </MetricGroup>
      <DataTable title="그룹별 자리 현황" heading="hidden" loading={isPending} rows={items} emptyText={data?.length ? '일치하는 그룹이 없습니다.':'등록한 그룹이 없습니다.'}
        rowAction={g => ({to:`/groups/${g.id}`,label:`${g.name} 상세`,title:`${g.name} (${g.email})\n${plans(g)}`})}
        filters={<>
          <TextField type="search" label="그룹 검색" compact placeholder="그룹, 계정, 초대 이메일" value={view.search} onChange={e => set({...view,search:e.target.value})} />
          <SelectField label="요금제" compact disabled={isPending} value={view.plan} onChange={e => set({...view,plan:e.target.value})}>
            <option value="">모든 요금제</option>
            {Array.from(new Map(all.flatMap(g => g.subscriptions).map(s => [s.planId,planName(s.plan)])),([id,name]) => <option key={id} value={id}>{name}</option>)}
          </SelectField>
          <SelectField compact label="배정 상태" value={view.state} onChange={e => set({...view,state:e.target.value})}>
            <option value="">배정 상태</option><option value="open">배정 후보</option><option value="blocked">배정 제외</option>
          </SelectField>
        </>}
        cardColumns={[
          {header:'그룹과 공유 요금제',cell:g => <div className={s.rowLink}>
            <strong>{g.name}</strong><small>{g.email}</small><small>{plans(g)}</small>
          </div>},
          {header:'배정과 자리 사용',cell:g => <div className={s.rowMeta}>
            {badge(g)}<small>사용 {occupied(g).length} / {g.capacity}석</small>
          </div>},
        ]}
        columns={[
          {header:'가족 그룹',min:114,max:200,cell:g => <strong>{g.name}</strong>},
          {header:'관리 계정',min:206,max:310,cell:g => g.email},
          {header:'공유 요금제',min:174,max:510,cell:plans},
          {header:'자리 사용',min:130,max:190,align:'center',cell:g => <><meter value={occupied(g).length} max={g.capacity} aria-label="내부 자리 사용" /> {occupied(g).length} / {g.capacity}</>},
          {header:'신규 배정',min:140,max:220,cell:badge},
        ]} />
    </>}
  </div>
}
