import { Alert, Retry } from '../../shared/ui/Alert'
import { LoadingField, Skeleton } from '../../shared/ui/Skeleton'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { useViewport } from '../../shared/ui/useViewport'
import { AccountStatus } from '../../shared/ui/AccountStatus'
import { Button } from '../../shared/ui/Button'
import { DataTable, type TableColumn } from '../../shared/ui/DataTable'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import type { Profile } from './profileModel'
import { ProfileGrip } from './ProfileGrip'
import d from './Profiles.module.css'

const kinds = { server:'서버', local:'로컬' }
const tabs = Object.entries({ all:'전체', ...kinds })

function revealSelected(button: HTMLButtonElement | null) {
  button?.scrollIntoView?.({block:'nearest'})
}

export function Assign({ ids, close }: { ids: Set<string>; close: () => void }) {
  const [params] = useSearchParams()
  const [id, setId] = useState(params.get('target'))
  const navigate = useNavigate()
  const { platform } = usePlatform()
  const { data, error, refetch } = useCollection<Profile>('/profiles')
  const { busy, save, error: failure } = useSave()
  const profile = data?.find(p => p.id === id) || data?.[0]
  const current = new Set(profile?.members.map(m => m.id))
  const added = Array.from(ids).filter(id => !current.has(id))

  async function assign() {
    if (!profile) return
    const saved = await save(`/profiles/${profile.id}`, { version:profile.version, ids:[...current,...added] }, 'PUT')
    if (saved) navigate(`/profiles?platform=${platform.id}&profile=${profile.id}`)
    else void refetch()
  }

  return <Dialog title="프로필에 배치" close={close} busy={busy}>
    {error ? <Retry message="프로필 목록을 불러오지 못했습니다." onClick={() => refetch()}>다시 시도</Retry>
      : !data ? <LoadingField label="대상 프로필" />
      : !profile ? <Link className={s.link} to="/profiles">먼저 프로필을 추가하세요</Link>
      : <>
        <SelectField label="대상 프로필" value={profile.id} onChange={e => setId(e.target.value)} disabled={busy}>
          {data.map(p => <option key={p.id} value={p.id}>{p.name} ({kinds[p.kind]})</option>)}
        </SelectField>
        <p>선택한 {ids.size}개 중 {added.length}개 추가 (기존 배치 {ids.size-added.length}개 제외)</p>
        <details><summary>추가할 계정 번호 확인</summary><p>{added.join(', ') || '모두 배치되어 있습니다.'}</p></details>
        {failure && <Alert className={s.error}>{failure.message}</Alert>}
      </>}
    <DialogActions>{!error && profile && <Button disabled={!added.length} loading={busy} onClick={assign}>{added.length}개 배치</Button>}</DialogActions>
  </Dialog>
}

function Members({profile,draft,edit,refresh}:{
  profile?:Profile; draft?:Profile; edit:(value?:Profile)=>void; refresh:()=>Promise<unknown>
}) {
  const {busy,save,error} = useSave()
  const [saved,show] = useState('')
  const [selection,select] = useState<{from:number;to:number;version:number}>()
  const reveal = useRef<string>(undefined)
  const members = (draft || profile)?.members || []
  const locked = busy || !!draft

  async function move(from:number,to:number) {
    if (!profile || locked || from === to) return
    const next = members.slice()
    const [member] = next.splice(from,1)
    if (to >= 0) {
      next.splice(to,0,member)
      reveal.current = member.id
    }
    show('')
    edit({...profile,members:next})
    const result = await save(`/profiles/${profile.id}`,{version:profile.version,ids:next.map(m => m.id)},'PUT')
    if (result) show(to >= 0 ? '순서 저장됨':'배치 해제됨')
    else {
      edit(profile)
      await refresh()
    }
    edit()
  }

  type Member = Profile['members'][number]
  const subscriptions = (m:Member) => m.plans.map(p => p.name).join(', ') || '구독 없음'
  function handle(member:Member) {
    const index = members.indexOf(member)
    return <ProfileGrip email={member.email} index={index} count={members.length} locked={locked}
      ref={button => {
        if (!button || reveal.current !== member.id) return
        reveal.current = undefined
        button.focus({preventScroll:true})
        button.closest('tr')?.scrollIntoView?.({block:'nearest'})
      }}
      move={to => void move(index,to)} open={() => profile && select({from:index,to:index,version:profile.version})} />
  }
  const columns: TableColumn<Member>[] = [
    {header:'순서',min:82,max:88,cell:m => <span className={d.order}>{handle(m)}<span>{members.indexOf(m)+1}</span></span>},
    {header:'계정 이메일',min:190,max:461,cell:m => m.email},
    {header:'구독',min:266,max:670,cell:m => {
      const plans = subscriptions(m)
      return <span title={plans}>{plans}</span>
    }},
    {header:'상태',min:94,max:108,cell:m => <AccountStatus status={m.accountStatus} />},
  ]
  return <>
    <DataTable title={profile?.name || '프로필 계정'} loading={!profile} loadingRows={10}
      description={profile ? `${kinds[profile.kind]} (계정 ${members.length}개)` : ''}
      hint={<span role="status" className={saved ? s.success:undefined}>{locked && !error ? '저장 중':saved}</span>}
      rowAction={m => ({to:`/accounts/${m.id}`,label:`${m.email} 상세`,title:`${m.email}\n${subscriptions(m)}`})}
      columns={columns} rows={members} emptyText="배치한 계정이 없습니다."
      cardColumns={[
        {header:'계정과 구독',cell:m => <div className={d.card}>
          {handle(m)}
          <div className={s.rowLink}><strong title={m.email}>{m.email}</strong><small>{subscriptions(m)}</small></div>
        </div>},
        {header:'상태와 순서',cell:m => <div className={s.rowMeta}>
          <AccountStatus status={m.accountStatus} /><small>{members.indexOf(m)+1}번</small>
        </div>},
      ]}
      actions={profile && !locked ? <Link className={s.primary} to={`/accounts?platform=${profile.platformId}&target=${profile.id}`}>계정 배치</Link>
        : <Button disabled>계정 배치</Button>}
      filters={error && <Alert className={s.error}>{error.message}</Alert>} />
    {selection && <Dialog title="계정 위치" close={() => select(undefined)}>
      {selection.version !== profile?.version ? <><Alert>배치가 바뀌었습니다. 최신 순서를 확인하세요.</Alert><DialogActions /></> : <>
        <p>{members[selection.from].email}</p>
        <SelectField label="배치 위치" value={selection.to} onChange={e => select({...selection,to:Number(e.target.value)})}>
          {members.map((member,i) => <option key={member.id} value={i}>{i+1}번{i === selection.from ? ' (현재)':''}</option>)}
          <option value={-1}>이 프로필에서 배치 해제</option>
        </SelectField>
        {selection.to === -1 && <p>다른 프로필의 배치와 계정 정보는 유지됩니다.</p>}
        <DialogActions>
          <Button variant={selection.to === -1 ? 'danger':'primary'} disabled={selection.from === selection.to} onClick={() => {
            select(undefined)
            void move(selection.from,selection.to)
          }}>{selection.to === -1 ? '배치 해제':'이동'}</Button>
        </DialogActions>
      </>}
    </Dialog>}
  </>
}

export function Profiles() {
  const compact = useViewport() !== 'desktop'
  const { platform, views } = usePlatform()
  const { key } = useLocation()
  const panels = useRef<HTMLDivElement>(null)
  const { data, refetch, error } = useCollection<Profile>('/profiles')
  const { busy, save, error: failure, clear } = useSave()
  const [params, setParams] = useSearchParams()
  const [previous] = useState(() => views.get('profileScroll') as {key:string;kind:string;profile:string;top:number}|undefined)
  const [kind, filter] = useState(previous?.key === key ? previous.kind : 'all')
  const [adding, open] = useState(false)
  const [draft, edit] = useState<Profile>()
  const profiles = kind === 'all' ? data : data?.filter(p => p.kind === kind)
  const current = profiles?.find(p => p.id === params.get('profile')) || profiles?.[0]
  const profile = current?.id
  useLayoutEffect(() => {
    const table = panels.current?.querySelector('table')
    if (!profile || !table) return
    if (previous?.key === key && previous.profile === profile) table.scrollTop = previous.top
    return () => { views.set('profileScroll',{key,kind,profile,top:table.scrollTop}) }
  },[key,kind,profile,previous,views])
  function select(profile: string) { setParams({ platform:platform.id, profile }, { replace: true }) }
  async function add(form: HTMLFormElement) {
    const item = await save<Profile>('/profiles', { ...Object.fromEntries(new FormData(form)), platformId:platform.id })
    if (item) {
      select(item.id)
      if (kind !== 'all') filter(item.kind)
      open(false)
    }
  }
  function choices() {
    if (error) return <Retry message="프로필 목록을 불러오지 못했습니다." onClick={() => refetch()}>다시 시도</Retry>
    if (!profiles) return <div className={s.pickList}>
      {(compact ? [1] : [1,2,3,4]).map(id => <Skeleton key={id} height={44} />)}
    </div>
    if (!current) return <p className={s.muted}>이 구분에 등록한 프로필이 없습니다.</p>
    if (compact) return <SelectField label="프로필 선택" compact value={current.id} disabled={!!draft} onChange={e => select(e.target.value)}>
      {profiles.map(p => <option key={p.id} value={p.id}>{p.name} ({kinds[p.kind]}, 계정 {p.members.length}개)</option>)}
    </SelectField>
    return <div className={s.pickList}>
      {profiles.map(p => <button key={p.id} type="button" aria-pressed={p === current} disabled={!!draft}
        ref={p === current ? revealSelected : undefined}
        onClick={() => select(p.id)}><span title={p.name}>{p.name}</span><small>{kinds[p.kind]} ({p.members.length}개)</small></button>)}
    </div>
  }
  return <div className={`${s.page} ${s.wide}`}>
    <div className={`${s.heading} ${d.heading}`}>
      <HelpHeading level="h1" title="브라우저 프로필">한 계정을 여러 프로필에 담을 수 있습니다. 왼쪽 손잡이를 끌거나 위아래 방향키로 이동하면 자동으로 저장됩니다. 손잡이를 누르면 위치를 선택하거나 배치를 해제할 수 있습니다.</HelpHeading>
      <div className={s.actions}>
        <Link className={s.secondary} to="/accounts">전체 계정 보기</Link>
        <Button disabled={!!draft} onClick={() => { clear(); open(true) }}>프로필 추가</Button>
      </div>
    </div>
    {adding && <Dialog title="프로필 추가" close={() => open(false)} busy={busy}>
      <form className={s.page} onSubmit={e => { e.preventDefault(); void add(e.currentTarget) }}>
        <SelectField label="구분" name="kind" defaultValue={kind === 'all' ? 'server' : kind}>{Object.entries(kinds).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</SelectField>
        <TextField required label="프로필 이름" name="name" maxLength={80} />
        {failure && <Alert>{failure.message}</Alert>}
        <DialogActions><Button type="submit" loading={busy}>저장</Button></DialogActions>
      </form>
    </Dialog>}
    <div ref={panels} className={`${s.master} ${d.profiles}`}>
      <section className={s.panel}>
        <div className={s.tabs} role="tablist" aria-label="프로필 구분">
          {tabs.map(([key,label],i) => <button type="button" key={key} id={`profile-${key}`}
            role="tab" aria-selected={kind === key} aria-controls="profile-list" tabIndex={kind === key ? 0 : -1}
            disabled={!!draft} onClick={() => filter(key)} onKeyDown={event => {
              const next = {ArrowLeft:(i+tabs.length-1)%tabs.length, ArrowRight:(i+1)%tabs.length,
                Home:0, End:tabs.length-1}[event.key]
              if (next === undefined) return
              event.preventDefault()
              filter(tabs[next][0])
              event.currentTarget.parentElement?.querySelectorAll('button')[next].focus()
            }}>{label} {data && <small>{key === 'all' ? data.length : data.filter(p => p.kind === key).length}</small>}</button>)}
        </div>
        <div role="tabpanel" id="profile-list" aria-labelledby={`profile-${kind}`} aria-busy={!data && !error}>
          {choices()}
        </div>
      </section>
      {(current || (!error && !data)) && <Members profile={current} key={current?.id} draft={draft} edit={edit} refresh={refetch} />}
    </div>
  </div>
}
