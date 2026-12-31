import { PageTitle } from '../../shared/ui/PageTitle'
import { Alert } from '../../shared/ui/Alert'
import { LoadingField, LoadingHeader, LoadingPanel } from '../../shared/ui/Skeleton'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useSession } from '../../app/Session'
import { useSave } from '../../app/useSave'
import { timestamp } from '../../shared/dates'
import { ApiError } from '../../shared/http/request'
import { invitations } from '../groups/model'
import { Button } from '../../shared/ui/Button'
import { CopyValue } from '../../shared/ui/CopyValue'
import { DataTable } from '../../shared/ui/DataTable'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { SelectField, TextAreaField, TextField } from '../../shared/ui/Field'
import { AccountStatus } from '../../shared/ui/AccountStatus'
import { Help, HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { ArchiveButton } from './Archive'
import { type Account, type AccountDetail, fields, needsAttention, statuses } from './model'

export function AccountPage({ edit = false }: { edit?: boolean }) {
  const { id } = useParams()
  const { search } = useLocation()
  const { request } = useSession()
  const { platform } = usePlatform()
  const { data: account, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['account', id], queryFn: () => request<AccountDetail>(`/accounts/${id}`),
  })
  if (isPending) return <div className={s.page}>
    <LoadingHeader title={edit ? '계정 수정':'계정 상세'}
      actions={edit ? ['취소','변경 저장']:['목록으로','보관함으로 이동','계정 수정']} />
    {edit ? <div className={s.split}>
      <section className={s.panel}><h2>기본 정보</h2><LoadingField label="플랫폼" />
        <div className={s.fields}>{fields.map(([key,label]) => <LoadingField key={key} label={label} />)}</div>
      </section>
      <LoadingPanel title="신규 배정 허용" />
    </div> : <div className={s.split}>
      <LoadingPanel title="계정 정보" labels={['플랫폼',...fields.map(([,label]) => label),'신규 배정','상태 확인']} />
      <div className={s.page}><LoadingPanel title="브라우저 프로필" /><LoadingPanel title="구독" /></div>
    </div>}
  </div>
  const unavailable = error instanceof ApiError && [401,403,404].includes(error.status)
  if (!account || account.platformId !== platform.id || (error && (!edit || unavailable))) return (
    <section className={s.panel}>
      <PageTitle>계정을 열 수 없습니다</PageTitle>
      <Alert>선택한 플랫폼과 계정 상태를 확인하세요.</Alert>
      <Link to="/accounts">목록으로</Link>
    </section>
  )
  if (account.archivedAt) return <div className={s.panel}><PageTitle>보관 중인 계정입니다</PageTitle>
    <Link to="/accounts/archive">보관함 보기</Link></div>
  if (edit) return <AccountForm key={account.id} account={account} refreshing={isFetching} refresh={() => void refetch()} />
  const {family,workspaces,checkedAt,checkedIn} = account
  const domain = account.email.indexOf('@') + 1
  const issue = needsAttention(account.accountStatus)
  const status = (state:keyof typeof invitations) => <StatusBadge tone={state === 'joined' ? 'success' : 'neutral'}>
    {invitations[state]}
  </StatusBadge>
  return (
    <div className={s.page}>
      <div className={s.heading}>
        <div><PageTitle>{account.email.slice(0,domain)}<wbr />{account.email.slice(domain)}</PageTitle></div>
        <div className={s.actions}>
          <Link className={s.secondary} to={`/accounts${search}`}>목록으로</Link>
          <ArchiveButton account={account} />
          <Link className={s.primary} to={`/accounts/${id}/edit${search}`}>계정 수정</Link>
        </div>
      </div>
      <div className={s.split}>
        <section className={s.panel}>
          <div className={s.heading}><h2>계정 정보</h2><AccountStatus status={account.accountStatus} /></div>
          <dl className={s.values}>
            <div><dt>플랫폼</dt><dd>{platform.name}</dd></div>
            {fields.map(([key, label]) => <div key={key}>
              <dt>{label}</dt><dd>{account[key] ? <CopyValue label={label} value={account[key]}
                onCopy={() => request(`/accounts/${account.id}/copy`,{ field:key })} /> : '미등록'}</dd>
            </div>)}
            <div><dt>신규 배정</dt><dd>{account.allowNew ? '허용' : '중지'}</dd></div>
            <div><dt>상태 확인</dt><dd>{checkedAt ? `${timestamp(checkedAt)} (${checkedIn || '프로필 미지정'})` : '확인 기록 없음'}</dd></div>
          </dl>
        </section>
        <div className={s.page}>
          <section className={s.scrollPanel}>
            <h2>브라우저 프로필</h2>
            {account.positions.length ? account.positions.map(p => <p key={p.id}>{p.name} ({p.slot}번)</p>) : '미배정'}
          </section>
          <section className={s.scrollPanel}><h2>구독 {account.plans.length}건</h2>
            {account.plans.length ? account.plans.map(({subscriptionId,name}) =>
              <Link className={s.textLink} key={subscriptionId} to={`/subscriptions/${subscriptionId}`}>{name}</Link>) : '등록된 구독이 없습니다.'}
            <Link className={s.secondary} to={`/subscriptions/new?account=${account.id}`}>구독 추가</Link>
          </section>
          {workspaces.map(w => <Link key={w.id} className={s.panel} to={`/subscriptions/${w.id}`}>
            {w.name} 총 {w.people}명 (초대 대기 포함)</Link>)}
        </div>
      </div>
      {family && <DataTable title={`${issue ? '영향을 확인할 구성원' : '가족 그룹 구성원'} ${family.members.length}명`} rows={family.members}
        description={family.extra !== 0 && (family.extra === null ? '명단 외 점유 수 미확인' : `명단 외 점유 ${family.extra}명 별도`)}
        actions={<Link className={s.secondary} to={`/groups/${family.id}`}>{family.name} 상세</Link>}
        hint={issue && '각 구성원의 실제 이용 상태를 확인하세요.'}
        emptyText="등록된 구성원이 없습니다."
        rowAction={m => ({
          to:m.buyerId ? `/buyers/${m.buyerId}` : `/groups/${family.id}`,
          label:`자리 ${m.slot} ${m.label} ${m.buyerId ? '구매자' : '그룹'} 상세`,
        })}
        columns={[
          {header:'자리',min:54,max:94,cell:m => m.slot},
          {header:'구성원',min:150,max:980,cell:m => <strong title={m.label}>{m.label}</strong>},
          {header:'가입 상태',min:134,max:225,cell:m => status(m.status)},
        ]}
        cardColumns={[
          {header:'자리와 구성원',cell:m => <div className={s.rowLink}>
            <strong>{m.label}</strong><small>자리 {m.slot}</small>
          </div>},
          {header:'가입 상태',cell:m => status(m.status)},
        ]} />}
    </div>
  )
}

export function AccountForm({ account, refresh, refreshing }: { account?: Account; refresh?: () => void; refreshing?:boolean }) {
  const { platform, options, choose } = usePlatform()
  const { search } = useLocation()
  const navigate = useNavigate()
  const { save, error, busy, clear } = useSave()
  const [original, setOriginal] = useState(account)
  const [text,setText] = useState<Partial<Account>>({})
  const [allowed, setAllowed] = useState(account?.allowNew ?? true)
  const [status,setStatus] = useState(account?.accountStatus ?? 'unverified')
  const [checked,setChecked] = useState(false)
  const reconfirm = original && status === original.accountStatus && status !== 'unverified'
  const conflict = error?.code === 'VERSION_CONFLICT'
  function compare() {
    if (!original || !account) return
    if (allowed === original.allowNew) setAllowed(account.allowNew)
    if (status === original.accountStatus && !checked) setStatus(account.accountStatus)
    setOriginal(account)
    clear()
  }
  async function submit(form: HTMLFormElement) {
    if (conflict) return
    const data = new FormData(form)
    const changes: Record<string, unknown> = { allowNew: data.has('allowNew'), accountStatus: data.get('accountStatus') }
    for (const [key] of fields) {
      if (!original || text[key] !== undefined) changes[key] = String(data.get(key)).trim() || null
    }
    if (original) {
      for (const [key, value] of Object.entries(changes)) {
        if ((original[key as keyof Account] ?? null) === value) delete changes[key]
      }
      if (reconfirm && checked) changes.accountStatus = status
      if (changes.accountStatus && data.get('profile')) changes.checkedProfileId = data.get('profile')
      changes.version = original.version
    } else changes.platformId = data.get('platformId')
    const saved = await save<Account>(original ? `/accounts/${original.id}` : '/accounts', changes, original ? 'PATCH' : 'POST')
    if (!saved) return refresh?.()
    const to = `/accounts/${saved.id}`
    if (saved.platformId !== platform.id) choose(saved.platformId, to)
    else navigate(to + search, { replace: true })
  }
  return (
    <form className={s.page} onChange={() => { if (error && error.code !== 'VERSION_CONFLICT') clear() }}
      onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
      <div className={s.heading}>
        <div><PageTitle>{account ? '계정 수정' : '계정 등록'}</PageTitle></div>
        <div className={s.actions}>
          <Link className={s.secondary} to={account ? `/accounts/${account.id}${search}` : `/accounts${search}`}>취소</Link>
          <Button type="submit" disabled={conflict} loading={busy}>{account ? '변경 저장' : '계정 저장'}</Button>
        </div>
      </div>
      {error && <div className={s.panel}>
        <Alert className={s.error}>{error.message}</Alert>
        {conflict && account && original && (refreshing || original.version === account.version ?
          <Button variant="secondary" loading={refreshing} onClick={refresh}>최신 정보 다시 불러오기</Button> :
          <>
            <div className={s.heading}>
              <div className={s.actions}>
                <strong>현재 저장값</strong>
                {fields.filter(([key]) => original[key] !== account[key]).map(([key,label]) =>
                  <span key={key}>{label} {account[key] || '미등록'}</span>)}
                <span>상태 {statuses[account.accountStatus]}</span>
                <span>신규 배정 {account.allowNew ? '허용' : '중지'}</span>
              </div>
              <Button variant="secondary" onClick={compare}>최신 버전과 합쳐 보기</Button>
            </div>
            <p className={s.muted}>직접 수정한 항목은 내 입력을 유지합니다. 합친 내용을 확인한 뒤 변경 저장을 눌러 주세요.</p>
          </>)}
      </div>}
      <div className={s.split}>
        <section className={s.panel}>
          <HelpHeading title="기본 정보">구독과 브라우저 프로필은 나중에 연결할 수 있습니다.</HelpHeading>
          <SelectField label="플랫폼" name="platformId" defaultValue={platform.id} disabled={!!account}>
            {options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SelectField>
          <div className={s.fields}>
            {fields.map(([key, label, type]) => {
              const saved = original?.[key] ?? ''
              const value = text[key] ?? saved
              const change = (next:string) => setText({...text,[key]:next === saved ? undefined : next})
              return type === 'textarea'
                ? <TextAreaField key={key} name={key} label={label} value={value} onChange={e => change(e.target.value)} />
                : <TextField key={key} name={key} label={label} type={type} required={key === 'email'}
                  value={value} onChange={e => change(e.target.value)} />
            })}
          </div>
        </section>
        <section className={s.panel}>
          <div className={s.withHelp}>
            <label className={s.check}>신규 배정 허용
              <input type="checkbox" role="switch" aria-checked={allowed} name="allowNew"
                checked={allowed} onChange={e => setAllowed(e.target.checked)} />
            </label>
            <Help label="신규 배정 허용">공유 설정, 남은 자리와 제공 기간을 함께 확인해 신규 후보로 표시합니다.</Help>
          </div>
          <SelectField label="확인한 계정 상태" name="accountStatus" value={status}
            onChange={e => { setStatus(e.target.value as Account['accountStatus']); setChecked(false) }}>
            {Object.entries(statuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </SelectField>
          {reconfirm && <label className={s.check}>
            <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
            같은 상태를 다시 확인함
          </label>}
          {original && original.positions.length > 0 && status !== 'unverified' && (!reconfirm || checked) &&
            <SelectField label="확인한 프로필" name="profile" defaultValue="">
              <option value="">프로필 미지정</option>
              {original.positions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </SelectField>}
        </section>
      </div>
    </form>
  )
}
