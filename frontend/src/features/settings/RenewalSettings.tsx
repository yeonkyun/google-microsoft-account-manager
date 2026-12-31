import { useRef, useState } from 'react'
import { usePlatform } from '../../app/Platform'
import { useSave } from '../../app/useSave'
import { Alert, Retry } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { TextAreaField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import styles from './RenewalSettings.module.css'
import { LoadingPanel } from '../../shared/ui/Skeleton'
import { defaultMessage, type RenewalMessage, renewalMessage, templateError, tokens, useRenewalMessage } from './renewalMessage'
import { SettingsTabs } from './SettingsTabs'

const examples = [
  {name:'Google AI Pro 5TB',expiry:'2027-01-31',start:'2027-02-01',end:'2027-04-30',months:3,amount:14400,credit:0},
  {name:'YouTube Premium',expiry:'2027-02-09',start:'2027-02-10',end:'2027-05-09',months:3,amount:9000,credit:0},
]

export function RenewalSettings() {
  const {platform} = usePlatform()
  const {path,data,error,refetch} = useRenewalMessage()
  const {save,busy,clear,error:failure} = useSave()
  const [draft,setDraft] = useState<RenewalMessage>()
  const [saved,show] = useState(false)
  const [both,select] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const template = draft?.template ?? data?.template ?? defaultMessage
  const invalid = templateError(template)
  function edit(value:string) {
    if (!data) return
    setDraft({template:value,version:draft?.version ?? data.version})
    clear()
    show(false)
  }
  async function submit() {
    if (!draft || invalid || busy) return
    if (await save(path,draft,'PATCH')) {
      setDraft(undefined)
      show(true)
    }
  }
  return <div className={s.page}>
    <SettingsTabs />
    {error && <Retry message="연장 안내문을 불러오지 못했습니다." variant="secondary" onClick={() => refetch()}>안내문 다시 불러오기</Retry>}
    {data ? <div className={s.split}>
      <form className={s.panel} onSubmit={e => { e.preventDefault(); void submit() }}>
        <div className={s.heading}>
          <HelpHeading title="연장 안내문">구매자의 연장 창에 표시됩니다. 자동으로 발송하지 않습니다.</HelpHeading>
          <Button variant="secondary" size="small" disabled={busy || template === defaultMessage} onClick={() => edit(defaultMessage)}>기본 문구 복원</Button>
        </div>
        <p className={s.muted}>적용 플랫폼 {platform.name}</p>
        <TextAreaField label="안내문 내용" ref={input} required maxLength={2000} rows={10} value={template} disabled={busy}
          onChange={e => edit(e.target.value)} error={invalid} help="변수를 누르면 커서 위치에 들어갑니다. 님, 개월, 원은 자동으로 붙습니다." />
        <fieldset className={styles.variables} aria-label="안내문 변수">{tokens.map(key => {
          const token = `{$${key}}`
          return <Button key={key} variant="soft" size="small" disabled={busy} onClick={() => {
            const field = input.current
            if (!field) return
            field.setRangeText(token,field.selectionStart,field.selectionEnd,'end')
            edit(field.value)
            field.focus()
          }}>{token}</Button>
        })}</fieldset>
        {failure && <Alert className={s.error}>{failure.message}</Alert>}
        <div className={s.actions}>
          <Button type="submit" disabled={!draft || !!invalid} loading={busy}>안내문 저장</Button>
          {failure?.code === 'VERSION_CONFLICT' && <Button variant="secondary" onClick={async () => {
            if ((await refetch()).isSuccess) { setDraft(undefined); clear() }
          }}>초안 버리고 최신 문구 불러오기</Button>}
          {saved && <p role="status" className={s.success}>연장 안내문을 저장했습니다.</p>}
        </div>
      </form>
      <aside className={s.scrollPanel}>
        <HelpHeading title="안내문 미리보기">구독을 여러 개 선택하면 구독 정보가 들어간 첫 줄부터 마지막 줄까지 반복하고 합계를 표시합니다. 인사말과 맺음말은 별도 줄에 쓰세요.</HelpHeading>
        <label className={s.check}>가상 구독 두 건으로 보기<input type="checkbox" checked={both} onChange={e => select(e.target.checked)} /></label>
        <p className={styles.preview}>{invalid ? '문구를 확인하면 미리보기가 표시됩니다.' :
          renewalMessage(template,'하늘',examples.slice(0,both ? 2:1))}</p>
      </aside>
    </div> : !error && <LoadingPanel title="연장 안내문" />}
  </div>
}
