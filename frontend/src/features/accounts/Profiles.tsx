import { LoadingField, Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { useViewport } from '../../shared/ui/useViewport'
import { AccountStatus } from '../../shared/ui/AccountStatus'
import { Button } from '../../shared/ui/Button'
import { DataTable, type TableColumn } from '../../shared/ui/DataTable'
import { Dialog } from '../../shared/ui/Dialog'
import { SelectField, TextField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import type { Profile } from './profileModel'

const kinds = { server:'서버', local:'로컬' }
const tabs = Object.entries({ all:'전체', ...kinds })

function revealSelected(button: HTMLButtonElement | null) {
  button?.scrollIntoView({block:'nearest'})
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
    {error ? <Button onClick={() => refetch()}>다시 시도</Button>
      : !data ? <LoadingField label="대상 프로필" />
      : !profile ? <Link className={s.link} to="/profiles">먼저 프로필을 추가하세요</Link>
      : <>
        <SelectField label="대상 프로필" value={profile.id} onChange={e => setId(e.target.value)} disabled={busy}>
          {data.map(p => <option key={p.id} value={p.id}>{p.name} ({kinds[p.kind]})</option>)}
        </SelectField>
        <p>선택한 {ids.size}개 중 {added.length}개 추가 (기존 배치 {ids.size-added.length}개 제외)</p>
        <details><summary>추가할 계정 번호 확인</summary><p>{added.join(', ') || '모두 배치되어 있습니다.'}</p></details>
        {failure && <p role="alert" className={s.error}>{failure.message}</p>}
        <Button disabled={!added.length} loading={busy} onClick={assign}>{added.length}개 배치</Button>
      </>}
  </Dialog>
}

function Members({ profile, draft, edit }: { profile: Profile | undefined; draft?: Profile; edit: (value?:Profile) => void }) {
  const { busy, save, error, clear } = useSave()
  const [saved, show] = useState(false)
  const current = draft || profile
  const members = current?.members || []
  function change(index: number, step: number) {
    if (!current) return
    const next = members.slice()
    const [item] = next.splice(index, 1)
    if (step) next.splice(index + step, 0, item)
    edit({ ...current, members:next })
    show(false)
  }
  async function submit() {
    if (!current) return
    if (await save(`/profiles/${current.id}`, { version:current.version, ids:members.map(m => m.id) }, 'PUT')) {
      edit(undefined)
      show(true)
    }
  }
  type Member = Profile['members'][number]
  const subscriptions = (m:Member) => m.plans.map(p => p.name).join(', ') || '구독 없음'
  const columns: TableColumn<Member>[] = [
      { header:'순서', min:52, max:64, align:'center', cell:m => members.indexOf(m)+1 },
      { header:'계정 이메일', min:190, max:461, cell:m => m.email },
      { header:'구독', min:draft ? 138 : 298, max:670, cell:m => {
        const plans = subscriptions(m)
        return <span title={plans}>{plans}</span>
      } },
      { header:'상태', min:94, max:108, align:'center', cell:m => <AccountStatus status={m.accountStatus} /> },
  ]
  const controls = (m:Member) => {
    const i = members.indexOf(m)
    return <div className={s.actions}>
      <Button size="small" variant="secondary" aria-label={`${m.email} 위로`} disabled={busy || !i} onClick={() => change(i,-1)}>↑</Button>
      <Button size="small" variant="secondary" aria-label={`${m.email} 아래로`} disabled={busy || i === members.length-1} onClick={() => change(i,1)}>↓</Button>
      <Button size="small" variant="soft" aria-label={`${m.email} 배치 해제`} disabled={busy} onClick={() => change(i,0)}>해제</Button>
    </div>
  }
  if (draft) columns.push({ header:'순서 변경 및 해제', min:172, max:192, cell:controls })
  return <DataTable title={profile?.name || '프로필 계정'} loading={!profile} loadingRows={10}
    description={profile ? `${kinds[profile.kind]} 프로필 (계정 ${members.length}개)` : ''}
    hint={draft ? '저장 후 적용됩니다.' : saved && <span role="status">저장했습니다.</span>}
    rowAction={draft ? undefined : m => ({to:`/accounts/${m.id}`,label:`${m.email} 상세`,title:`${m.email}\n${subscriptions(m)}`})}
    columns={columns} rows={members} emptyText="배치한 계정이 없습니다."
    cardColumns={draft ? [
      {header:'계정 순서 편집',cell:m => <>
        <span className={s.caption}><span><strong>{m.email}</strong></span><AccountStatus status={m.accountStatus} /></span>
        <span className={s.caption}><span>{subscriptions(m)}</span></span>
        <div className={s.heading}><strong>{members.indexOf(m)+1}번</strong>{controls(m)}</div>
      </>},
    ] : [
      {header:'계정과 구독',cell:m => <div className={s.rowLink}>
        <strong>{m.email}</strong><small>{subscriptions(m)}</small>
      </div>},
      {header:'상태와 순서',cell:m => <div className={s.rowMeta}>
        <AccountStatus status={m.accountStatus} /><small>{members.indexOf(m)+1}번</small>
      </div>},
    ]}
    actions={<div className={s.actions}>{draft ? <>
      <Button disabled={busy} variant="secondary" onClick={() => { edit(); clear() }}>취소</Button>
      <Button loading={busy} onClick={submit}>순서 저장</Button></> : <>
      <Button disabled={!members.length} variant="secondary" onClick={() => edit(profile)}>순서 편집</Button>
      {profile ? <Link className={s.primary} to={`/accounts?platform=${profile.platformId}&target=${profile.id}`}>계정 배치</Link>
        : <Button disabled>계정 배치</Button>}
    </>}</div>}
    filters={error && <p role="alert" className={s.error}>{error.message}</p>} />
}

export function Profiles() {
  const compact = useViewport() !== 'desktop'
  const { platform } = usePlatform()
  const { data, refetch, error } = useCollection<Profile>('/profiles')
  const { busy, save, error: failure, clear } = useSave()
  const [params, setParams] = useSearchParams()
  const [kind, filter] = useState('all')
  const [adding, open] = useState(false)
  const [draft, edit] = useState<Profile>()
  const profiles = kind === 'all' ? data : data?.filter(p => p.kind === kind)
  const current = profiles?.find(p => p.id === params.get('profile')) || profiles?.[0]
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
    if (error) return <Button onClick={() => refetch()}>다시 시도</Button>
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
    <div className={s.heading}>
      <HelpHeading level="h1" title="브라우저 프로필">계정의 배치와 순서만 관리합니다. 한 계정을 여러 프로필에 담을 수 있습니다.</HelpHeading>
      <div className={s.actions}>
        <Link className={s.secondary} to="/accounts">전체 계정 보기</Link>
        <Button disabled={!!draft} onClick={() => { clear(); open(true) }}>프로필 추가</Button>
      </div>
    </div>
    {adding && <Dialog title="프로필 추가" close={() => open(false)} busy={busy}>
      <form className={s.page} onSubmit={e => { e.preventDefault(); void add(e.currentTarget) }}>
        <SelectField label="구분" name="kind" defaultValue={kind === 'all' ? 'server' : kind}>{Object.entries(kinds).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</SelectField>
        <TextField required label="프로필 이름" name="name" maxLength={80} />
        {failure && <p role="alert">{failure.message}</p>}
        <Button type="submit" loading={busy}>저장</Button>
      </form>
    </Dialog>}
    <div className={s.master}>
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
      {(current || (!error && !data)) && <Members profile={current} key={current?.id} draft={draft} edit={edit} />}
    </div>
  </div>
}
