import { Skeleton } from '../../shared/ui/Skeleton'
import { useState } from 'react'
import { Link } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useCollection } from '../../app/useCollection'
import { useSave } from '../../app/useSave'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { Dialog } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import s from '../../shared/ui/Page.module.css'
import type { Plan } from '../subscriptions/model'
import type { Reminder } from './reminders'
import { SettingsTabs } from './SettingsTabs'

const when = (r:Reminder) => r.days ? `${r.days}일 전부터` : '당일'

export function ReminderSettings() {
  const { platform } = usePlatform()
  const { data, error, isPending, refetch } = useCollection<Reminder>('/reminders')
  const plans = useCollection<Plan>('/plans')
  const [editing, edit] = useState<Reminder | 'new'>()
  const { save, busy, error:failure, clear } = useSave()
  const current = editing === 'new' ? undefined : editing
  const buyer = data?.find(r => r.kind === 'buyer')
  const [notice,show] = useState('')
  function begin(rule:Reminder | 'new') { edit(rule); clear(); show('') }

  async function submit(form: HTMLFormElement) {
    const input = new FormData(form)
    const saved = await save<Reminder>(current ? `/reminders/${current.id}` : '/reminders', {
      name:input.get('name'), days:Number(input.get('days')), active:input.has('active'), platformId:platform.id, version:current?.version,
    },current ? 'PATCH':'POST')
    if (saved) { edit(undefined); show(`${saved.name} 알림을 저장했습니다.`) }
  }
  const planCount = (r:Reminder) => plans.isPending ? <Skeleton width={60} /> : plans.data ? `${plans.data.filter(p => p.reminderIds.includes(r.id)).length}개` : '—'
  const change = (r:Reminder) => <Button variant="secondary" aria-label={`${r.name} 수정`} onClick={() => begin(r)}>수정</Button>
  return <div className={s.page}>
    <SettingsTabs description="오늘 할 일에 표시할 항목과 시점을 정합니다." />
    {notice && <p role="status" className={s.success}>{notice}</p>}
    <div className={s.split}>
      <div className={s.page}>
        {isPending && <section className={s.panel} aria-busy="true">
          <h2>구매자 만료 알림</h2>
          <div className={s.heading}><Skeleton width="45%" /><Skeleton width={112} height={40} /></div>
        </section>}
        {buyer && <section className={s.panel}>
          <h2>구매자 만료 알림</h2>
          <div className={s.heading}>
            <p>{buyer.active ? `만료 ${when(buyer)} · 구매자별 한 번 표시` : '꺼짐'}</p>
            <Button variant="secondary" onClick={() => begin(buyer)}>만료 알림 수정</Button>
          </div>
        </section>}
        <DataTable title="운영 계정의 구독 알림" rows={data?.filter(r => r.kind !== 'buyer') || []}
          actions={<Button onClick={() => begin('new')}>알림 추가</Button>}
          cardColumns={[
            {header:'알림과 표시 조건',cell:r => <>
              <strong>{r.name}</strong>
              <span className={s.caption}>{when(r)} · 요금제 {planCount(r)} · {r.active ? '켜짐':'꺼짐'}</span>
            </>},
            {header:'편집',cell:change},
          ]}
          columns={[
            { header:'알림 이름', min:149, max:412, cell:r => r.name },
            { header:'표시 시점', min:116, max:260, cell:when },
            { header:'연결된 요금제', min:116, max:230, cell:planCount },
            { header:'사용', min:74, max:110, cell:r => r.active ? '켜짐' : '꺼짐' },
            { header:'동작', min:86, max:95, cell:change },
          ]}
          loading={isPending} error={error ? {message:'알림 조회에 실패했습니다.',retry:() => void refetch()}:undefined}
          footer="알림을 꺼도 저장한 날짜는 유지됩니다. 구매자에게 자동으로 발송하지 않습니다." />
      </div>
      <aside className={s.panel} aria-label="알림 적용 방법">
        <h2>알림 적용 방법</h2>
        <p>알림을 요금제에 연결하고 계정별 구독에서 실제 날짜를 입력하세요. 날짜를 비워 둔 알림은 건너뜁니다.</p>
        <Link className={s.secondary} to="/plans">요금제 관리</Link>
      </aside>
    </div>
    {editing && <Dialog title={current ? '알림 수정':'알림 추가'} busy={busy} close={() => edit(undefined)}>
      <form className={s.page} onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
        <TextField label="알림 이름" name="name" defaultValue={current?.name} required maxLength={64} />
        <TextField label="며칠 전부터" name="days" type="number" min="0" required step="1" defaultValue={current?.days ?? 3} hint="0을 입력하면 당일에 표시합니다." />
        <label className={s.check}>알림 사용<input name="active" type="checkbox" defaultChecked={current?.active ?? true} /></label>
        {failure && <p role="alert" className={s.error}>{failure.message}</p>}
        <Button type="submit" loading={busy}>저장</Button>
      </form>
    </Dialog>}
  </div>
}
