import { LoadingHeader, LoadingPanel, LoadingField, Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { useParams } from 'react-router'
import { Link, useNavigate } from '../../app/links'
import { usePlatform, useView } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { money, validCost, won } from '../../shared/money'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { SelectField, TextField } from '../../shared/ui/Field'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import s from '../../shared/ui/Page.module.css'
import { modes, type Plan, planName } from './model'
import type { Reminder } from '../settings/reminders'

const currencies = [...new Set(['KRW','JPY','USD','EUR',...Intl.supportedValuesOf('currency')])]

export function Plans() {
  const { platform } = usePlatform()
  const { data, error, refetch, isPending } = useCollection<Plan>('/plans')
  const rules = useCollection<Reminder>('/reminders')
  const [values, filter] = useView('plans',{ search:'', currency:'' })
  const rows = data?.filter(p => (!values.currency || p.currency === values.currency) &&
    planName(p).toLowerCase().includes(values.search.trim().toLowerCase())) || []
  const cycle = (p:Plan) => p.cycle === 1 ? '매월' : '매년'
  const cost = (p:Plan) => p.perSeat ? '좌석별 과금' : money(p.cost,p.currency)
  const monthly = (p:Plan) => p.mode === 'none' || p.workspace ? '—' : won(p.monthlyWon)
  const sharing = (p:Plan) => p.workspace ? '워크스페이스' : modes[p.mode]
  const reminders = (p:Plan) => {
    const names = rules.data?.filter(r => p.reminderIds.includes(r.id)).map(r => r.name).join(', ')
    return rules.isPending ? <Skeleton width="68%" /> : <span title={names}>{rules.error ? '확인 필요' : names || '—'}</span>
  }
  return <DataTable title="요금제" heading="h1" summary hint={`${platform.name} · 결제 통화가 다르면 같은 상품도 따로 등록할 수 있습니다.`}
    actions={<Link className={s.primary} to="/plans/new">요금제 등록</Link>}
    filters={<>
      <TextField type="search" label="요금제 검색" compact placeholder="요금제 이름 검색" value={values.search}
        onChange={e => filter({ ...values, search:e.target.value })} />
      <SelectField label="통화" compact value={values.currency} onChange={e => filter({ ...values,currency:e.target.value })}>
        <option value="">모든 통화</option>
        {Array.from(new Set(data?.map(p => p.currency)), code => <option key={code}>{code}</option>)}
      </SelectField>
    </>}
    loading={isPending} rows={rows} emptyText={data?.length ? '검색 조건에 맞는 요금제가 없습니다.' : '등록한 요금제가 없습니다.'}
    error={error ? { message:'요금제를 가져오지 못했습니다.', retry:() => void refetch() } : undefined}
    cardColumns={[
      {header:'요금제와 공급사 요금',cell:p => <Link className={s.rowLink} to={`/plans/${p.id}/edit`} title={`${planName(p)} 수정`}>
        <span className={s.caption}><strong>{p.name}</strong> <strong>({p.currency})</strong></span>
        <span className={s.srOnly}>수정</span>
        <small>공급사 {cycle(p)} {cost(p)}</small>
        <small>알림 {reminders(p)}</small>
      </Link>},
      {header:'공유와 월 이용료',cell:p => <div className={s.rowMeta}>
        <StatusBadge>{sharing(p)}</StatusBadge>
        <small>월 이용료 {monthly(p)}</small><small>계정 {p.accountCount}개</small>
      </div>},
    ]}
    columns={[
      { header:'요금제', min:175, max:334, cell:p => <strong>{p.name}</strong> },
      { header:'통화', min:75, max:147, cell:p => <StatusBadge tone={p.currency === 'KRW' ? 'neutral':'selected'}>{p.currency}</StatusBadge> },
      { header:'주기', min:72, max:90, cell:cycle },
      { header:'공급사 기본 요금', min:132, max:210, align:'right', cell:cost },
      { header:'월 이용료', min:95, max:175, align:'right', cell:monthly },
      { header:'공유 방식', min:108, max:186, cell:sharing },
      { header:'연결된 알림', min:150, max:290, cell:reminders },
      { header:'계정 수', min:72, max:124, align:'right', cell:p => `${p.accountCount}개` },
      { header:'동작', min:83, max:102, cell:p => <Link className={s.secondary} to={`/plans/${p.id}/edit`}>수정</Link> },
    ]}
    footer="월 이용료 변경은 새 신청과 연장에 적용됩니다. 이미 확정한 금액과 기간은 유지합니다." />
}

export function PlanEditor() {
  const { platform } = usePlatform()
  const { id } = useParams()
  const { data, isPending, error, refetch } = useCollection<Plan>('/plans')
  if (isPending) return <div className={s.page}>
    <LoadingHeader title={id ? '요금제 수정':'요금제 등록'} subtitle={platform.name} actions={['취소',id ? '변경 저장':'요금제 저장']} />
    <div className={s.split}>
      <section className={s.panel}>
        <h2>상품 정보</h2>
        <LoadingField label="요금제 이름" />
        <div className={s.fields}>
          <LoadingField label="공급사 결제 통화" /><LoadingField label="기본 결제 주기" />
          <LoadingField label="공급사 기본 요금" />
        </div>
        <h2>공유 설정</h2><LoadingField label="공유 방식" />
      </section>
      <div className={s.page}><LoadingPanel title="선택 미리보기" /><LoadingPanel title="연결할 알림" /></div>
    </div>
  </div>
  if (error) return <Button onClick={() => void refetch()}>다시 시도</Button>
  const item = data?.find(p => p.id === id)
  if (id && !item) return <Link to="/plans">요금제 목록으로 돌아가기</Link>
  return <PlanForm key={id || 'new'} item={item} />
}

function PlanForm({ item }: { item?:Plan }) {
  const { platform, views } = usePlatform()
  const rules = useCollection<Reminder>('/reminders')
  const navigate = useNavigate()
  const { save, busy, error } = useSave()
  const [plan,set] = useState<Plan>(() => item || { id:'', platformId:platform.id, version:0, name:'', currency:'KRW',
    cost:'0', cycle:1, mode:'none', monthlyWon:0, accountCount:0, hasSubscriptions:false, workspace:false, perSeat:false, reminderIds:[] })
  const { mode, currency, workspace, perSeat, cost } = plan
  const locked = plan.hasSubscriptions
  const valid = validCost(cost,currency)
  function update(changes: Partial<Plan>) { set({ ...plan,...changes }) }
  async function submit() {
    const { id, accountCount, hasSubscriptions, ...body } = plan
    const result = await save<Plan>(id ? `/plans/${id}` : '/plans', {
      ...body, name:plan.name.trim(), cost:perSeat ? '0':cost,
      monthlyWon:mode === 'none' || workspace ? 0:plan.monthlyWon,
    },id ? 'PATCH':'POST')
    if (result) {
      if (!id) views.delete(`${platform.id}:plans`)
      navigate('/plans',{ replace:true })
    }
  }
  return <form className={s.page} onSubmit={e => { e.preventDefault(); void submit() }}>
    <div className={s.heading}>
      <div><h1>요금제 {item ? '수정' : '등록'}</h1><p className={s.muted}>{platform.name}</p></div>
      <div className={s.actions}><Link className={s.secondary} to="/plans">취소</Link>
        <Button loading={busy} disabled={!perSeat && !valid} type="submit">{item ? '변경 저장':'요금제 저장'}</Button></div>
    </div>
    {error && <p role="alert" className={s.error}>{error.message}</p>}
    <div className={s.split}>
      <section className={s.panel}>
        <h2>상품 정보</h2>
        <TextField label="요금제 이름" required maxLength={100} value={plan.name} onChange={e => update({name:e.target.value})} />
        <div className={s.fields}>
          <SelectField label="공급사 결제 통화" value={currency} disabled={locked} onChange={e => update({currency:e.target.value})}>
            {currencies.map(code => <option key={code}>{code}</option>)}
          </SelectField>
          <SelectField label="기본 결제 주기" value={plan.cycle} onChange={e => update({cycle:Number(e.target.value)})}>
            <option value={1}>매월</option><option value={12}>매년</option>
          </SelectField>
          {!perSeat && <TextField name="cost" label={`공급사 기본 요금 (${currency})`} required inputMode="decimal" value={cost}
            onChange={e => update({ cost:e.target.value })} error={valid ? '' : '통화에 맞는 금액을 입력하세요.'} />}
          {mode !== 'none' && !workspace && <TextField label="구매자 월 이용료 (원)" name="monthlyWon" type="number"
            required min="0" step="1" defaultValue={plan.monthlyWon} onChange={e => update({ monthlyWon:Number(e.target.value) })} />}
        </div>
        <h2>공유 설정</h2>
        <div className={s.fields}>
          <SelectField label="공유 방식" value={mode} disabled={locked} onChange={e =>
            update({mode:e.target.value as Plan['mode'], workspace:false, perSeat:false})}>
            {Object.entries(modes).map(([value,name]) => <option key={value} value={value}>{name}</option>)}
          </SelectField>
          {mode === 'member' && <SelectField label="그룹 유형" value={workspace ? 'workspace':'family'} disabled={locked}
            onChange={e => update({workspace:e.target.value === 'workspace', perSeat:false, pendingSeats:'send'})}>
            <option value="family">가족 그룹</option><option value="workspace">워크스페이스</option>
          </SelectField>}
          {workspace && <>
            <SelectField label="공급사 과금 기준" value={perSeat ? 'seat':'fixed'} disabled={locked} onChange={e => update({perSeat:e.target.value === 'seat'})}>
              <option value="fixed">고정 요금</option><option value="seat">좌석별 과금</option>
            </SelectField>
            <SelectField label="초대 대기 중 좌석 처리" disabled={locked} value={plan.pendingSeats} onChange={e => update({pendingSeats:e.target.value as Plan['pendingSeats']})}>
              <option value="send">발송할 때 차감</option><option value="accept">수락할 때 차감</option>
            </SelectField>
          </>}
        </div>
        <p className={s.muted}>{locked ? '이 요금제를 선택한 구독이 있습니다. 통화나 공유 조건이 다르면 새 요금제로 등록하세요.' :
          mode === 'none' ? '결제일과 비용만 관리합니다.' : workspace ? '좌석 수와 등급은 구독을 등록할 때 입력합니다.' :
          mode === 'group' ? '그룹에 속한 모든 구성원에게 적용합니다.' : '구성원마다 실제 공유 상태를 기록합니다.'}</p>
      </section>
      <section className={s.panel}>
        <h2>선택 미리보기</h2><strong>{plan.name ? planName(plan):'요금제 이름을 입력하세요.'}</strong>
        <p>{modes[mode]} · {plan.cycle === 1 ? '매월':'매년'} {perSeat ? '좌석별 과금': valid && money(cost,currency)}</p>
        {mode !== 'none' && !workspace && <p>구매자 월 이용료 · {won(plan.monthlyWon)}</p>}
        <div className={s.heading}><h2>연결할 알림</h2><Link className={s.link} to="/settings/reminders">알림 설정</Link></div>
        {rules.isPending && <Skeleton width="72%" />}
        {rules.error && <Button variant="secondary" onClick={() => rules.refetch()}>알림 다시 불러오기</Button>}
        {rules.data?.filter(r => r.kind !== 'buyer').map(r => <label key={r.id} className={s.check}>
          {r.name} · {r.active ? `${r.days}일 전`:'꺼짐'}
          <input type="checkbox" checked={plan.reminderIds.includes(r.id)}
            onChange={e => update({reminderIds:e.target.checked ? [...plan.reminderIds,r.id] : plan.reminderIds.filter(id => id !== r.id)})} />
        </label>)}
      </section>
    </div>
  </form>
}
