import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import { Reconfirm } from '../../shared/ui/Reconfirm'
import type { Account } from './model'

type Archived = Pick<Account, 'id' | 'email' | 'version'> & {
  archivedAt: string; trades: number; blockers: string[]
  groupId?:string; subscriptions:{id:string;name:string}[]
}
type Choice = { account: Archived; action?: 'erase' | 'restore' }

export function ArchiveButton({ account }: { account: Account }) {
  const [opened, open] = useState(false)
  const { save, busy, error, clear } = useSave()
  const navigate = useNavigate()
  async function move() {
    const saved = await save(`/accounts/${account.id}/archive`, { version: account.version })
    if (saved) navigate(`/accounts/archive?platform=${account.platformId}`, { replace: true })
  }
  return <>
    <Button variant="secondary" onClick={() => { clear(); open(true) }}>보관함으로 이동</Button>
    {opened && <Dialog title="이 계정을 보관할까요?" busy={busy} close={() => open(false)}>
      <strong>{account.email}</strong>
      <p>일반 목록과 신규 배정에서 제외됩니다. 기존 약정과 외부 정기결제는 유지됩니다.</p>
      {account.plans.length > 0 && <p>연결된 구독 {account.plans.map(p => p.name).join(', ')}</p>}
      {error && <Alert>{error.message}</Alert>}
      <DialogActions><Button onClick={move} loading={busy}>보관하기</Button></DialogActions>
    </Dialog>}
  </>
}

export function Archive() {
  const { platform, views } = usePlatform()
  const { data, refetch, error, isPending } = useCollection<Archived>('/archive')
  const cache = useQueryClient()
  const { save, busy, error: failure, clear } = useSave()
  const [search, filter] = useState('')
  const [selection, select] = useState<Choice>()
  const [message, show] = useState('')
  const statusRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (message) statusRef.current?.focus() }, [message])
  const rows = data?.filter(a => a.email.toLowerCase().includes(search.trim().toLowerCase())) ?? []
  const erase = selection?.action === 'erase'

  async function apply(form: HTMLFormElement) {
    if (!selection?.action) return
    const { account: { id, version }, action } = selection
    if (erase) {
      const password = new FormData(form).get('password')
      form.reset()
      const result = await save<{ confirmed:boolean }>('/session/confirm', { action, target:id, password })
      if (!result?.confirmed) return
    }
    const saved = await save(`/accounts/${id}/${action}`, { version })
    if (!saved) return void refetch()
    select(undefined)
    if (erase) {
      views.clear()
      cache.removeQueries({ type:'inactive' })
    }
    show(erase ? '계정 정보를 삭제했습니다. 거래 이력은 유지됩니다.' : '계정을 복원했습니다.')
  }

  const archivedDay = (a:Archived) => new Date(a.archivedAt).toLocaleDateString('ko-KR', { timeZone:'Asia/Seoul' })
  const blockers = (a:Archived) => a.blockers.join(', ') || '없음'
  return <div className={s.page}>
    {message && <p ref={statusRef} tabIndex={-1} role="status" className={s.success}>{message}</p>}
    <DataTable title="보관함" heading="h1" description={`${platform.name} 계정 ${data?.length ?? '…'}개 보관 중`} summary
      rowAction={account => ({label:`${account.email} 보관 계정 관리`,title:account.email,onClick:() => { clear(); show(''); select({account}) }})}
      actions={<Link className={s.secondary} to={`/accounts?platform=${platform.id}`}>목록으로</Link>}
      filters={<TextField label="보관 계정 검색" type="search" placeholder="이메일 검색" compact value={search} onChange={e => filter(e.target.value)} />}
      rows={rows} loading={isPending} emptyText={search ? '일치하는 계정이 없습니다.' : '보관한 계정이 없습니다.'}
      error={error ? { message:'보관함을 열지 못했습니다.', retry: () => void refetch() } : undefined}
      cardColumns={[{header:'보관 계정과 남은 업무',cell:a => <div className={s.rowLink}>
        <strong title={a.email}>{a.email}</strong>
        <small>보관 {archivedDay(a)} (거래 {a.trades}건)</small>
        <small>남은 업무 {blockers(a)}</small>
      </div>}]}
      columns={[
        { header:'관리 계정', min:216, max:405, cell:a => a.email },
        { header:'보관 날짜', min:141, max:216, align:'center', cell:archivedDay },
        { header:'연결된 거래', min:133, max:238, align:'center', cell:a => `${a.trades}건` },
        { header:'남은 업무', min:160, max:360, cell:blockers },
      ]} />
    {selection && !selection.action && <Dialog title="보관 계정 관리" close={() => select(undefined)}>
      <strong>{selection.account.email}</strong>
      <p>남은 업무 {blockers(selection.account)}</p>
      <div className={s.actions}>
        <Button onClick={() => select({...selection,action:'restore'})}>복원</Button>
        <Button variant="secondary" onClick={() => select({...selection,action:'erase'})}>영구 삭제</Button>
      </div>
      <DialogActions />
    </Dialog>}
    {selection?.action && <Dialog title={erase ? '저장한 계정 정보를 삭제할까요?' : '이 계정을 복원할까요?'} close={() => select(undefined)} busy={busy}>
      <strong>{selection.account.email}</strong>
      <form className={s.page} onSubmit={e => { e.preventDefault(); void apply(e.currentTarget) }}>
        {erase ? <>
          <p className={s.warning}>계정 정보, 프로필 연결과 계정 전용 증빙 파일을 삭제합니다. 되돌릴 수 없습니다.</p>
          <p>연결된 거래 {selection.account.trades}건과 초대 및 이용 이력은 유지합니다. 외부 계정과 정기결제는 변경되지 않습니다.</p>
          {selection.account.blockers.length ? <>
            <p role="alert">먼저 처리할 항목 {selection.account.blockers.join(', ')}</p>
            <div className={s.actions}>
              {selection.account.groupId && <Link className={s.secondary} to={`/groups/${selection.account.groupId}`}>그룹 확인</Link>}
              {selection.account.subscriptions.map(({id,name}) =>
                <Link key={id} className={s.secondary} to={`/subscriptions/${id}`}>{name}</Link>)}
            </div>
          </> : <Reconfirm />}
        </> : <p>계정 목록과 기존 프로필에 다시 표시합니다. 신규 배정 설정은 유지됩니다.</p>}
        {failure && <Alert className={s.error}>{failure.message}</Alert>}
        <DialogActions>
          <Button type="submit" loading={busy} disabled={erase && !!selection.account.blockers.length}
            variant={erase ? 'danger' : 'primary'}>{erase ? '계정 정보 영구 삭제' : '복원하기'}</Button>
        </DialogActions>
      </form>
    </Dialog>}
  </div>
}
