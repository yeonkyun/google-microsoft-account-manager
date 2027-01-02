import {useState} from 'react'
import { Alert } from './Alert'
import {usePlatform} from '../../app/Platform'
import {useSession} from '../../app/Session'
import {day} from '../../shared/dates'
import {download} from '../../shared/download'
import {ApiError} from '../../shared/http/request'
import {type List,type Sheet,csv,listNames,lists,workbook} from '../../shared/spreadsheet'
import {Button} from './Button'
import {Dialog,DialogActions} from './Dialog'
import {SelectField} from './Field'
import {Reconfirm} from './Reconfirm'
import s from './Page.module.css'
import e from './Export.module.css'

type Row = {id:string;label?:string}
type Options = {kind:List;month?:string;rows:Row[];selection?:string[]}

export function ExportButton(props:Options) {
  const [open,set] = useState(false)
  return <>
    <Button variant="secondary" disabled={!props.rows.length} onClick={() => set(true)}>내보내기</Button>
    {open && <ExportDialog {...props} close={() => set(false)} />}
  </>
}

function toggle<T>(list:T[],key:T) {
  return list.includes(key) ? list.filter(k => key !== k):[...list,key]
}

function ExportDialog({kind,rows,month,selection,close}:Options & {close:()=>void}) {
  const {request} = useSession()
  const {platform} = usePlatform()
  const [snapshot] = useState(rows)
  const [chosen,choose] = useState(() => new Set(selection?.length ? selection:snapshot.map(r => r.id)))
  const [fields,select] = useState(lists[kind].filter(c => !['복구 이메일','전화번호','메모'].includes(c)))
  const [format,setFormat] = useState('xlsx')
  const [busy,setBusy] = useState(false)
  const [error,fail] = useState('')
  const [notice,done] = useState('')
  const ids = snapshot.filter(r => chosen.has(r.id)).map(r => r.id)
  const columns = lists[kind].filter(c => fields.includes(c))
  async function save(form:HTMLFormElement) {
    if (busy || !ids.length || !columns.length) return
    setBusy(true)
    fail('')
    const data = new FormData(form)
    const password = form.querySelector<HTMLInputElement>('input[name="password"]')
    if (password) password.value = ''
    try {
      const check = await request<{confirmed:boolean}>('/session/confirm',{
        action:'export',target:`${platform.id}/${kind}`,password:data.get('password'),
      })
      if (!check.confirmed) return fail('본인 확인이 필요합니다.')
      const rows = await request<Sheet>('/exports',{platformId:platform.id,kind,month,columns,ids})
      if (rows.length !== ids.length+1 || rows.some(r => r.length !== columns.length) ||
          columns.some((c,i) => c !== rows[0][i])) return fail('내보내기 대상이 변경됐습니다. 다시 확인하세요.')
      const filename = `Orbit-${listNames[kind]}-${month || day()}.${format}`
      let warning = ''
      if (format === 'xlsx') {
        download(await workbook(rows),filename)
      } else {
        const {text,omitted} = csv(rows)
        if (omitted) warning = ` 지원하지 않는 문자가 포함된 ${omitted}칸은 비웠습니다.`
        download(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}),filename)
      }
      done(`${filename} (${ids.length}행) 다운로드를 요청했습니다.${warning}`)
    } catch (err) {
      fail(err instanceof ApiError ? err.message:'파일을 만들지 못했습니다. 선택 범위를 확인하고 다시 시도하세요.')
    } finally {
      setBusy(false)
    }
  }
  return <Dialog title={`${listNames[kind]} 내보내기`} close={close} busy={busy}>
    {notice ? <><p role="status">{notice}</p><DialogActions /></>:<form className={s.page} onSubmit={ev => { ev.preventDefault();void save(ev.currentTarget) }}>
      <p>{platform.name} {month} 검색 결과 {snapshot.length}건 중 <strong>{ids.length}행 {columns.length}열</strong></p>
      <fieldset className={e.fieldset} disabled={busy}>
        <legend>행 선택</legend>
        <div className={s.actions}>
          {selection?.length ? <Button size="small" variant="soft" onClick={() => choose(new Set(selection))}>선택한 행</Button>:null}
          <Button size="small" variant="secondary" onClick={() => choose(new Set(snapshot.map(r => r.id)))}>검색 결과 전체</Button>
          {kind !== 'accounts' && <Button size="small" variant="secondary" onClick={() => choose(new Set())}>모두 해제</Button>}
        </div>
        {kind === 'accounts' ? <p className={s.muted}>‘계정 선택’으로 여러 페이지에서 계정을 고를 수 있습니다.</p>:
          <details><summary>개별 행 선택</summary>
            <div className={e.rows}>{snapshot.map(row => <label key={row.id} className={s.check}>
              <span title={row.label}>{row.label}</span>
              <input type="checkbox" checked={chosen.has(row.id)} onChange={() => choose(new Set(toggle([...chosen],row.id)))} />
            </label>)}</div>
          </details>}
      </fieldset>
      <fieldset className={e.fieldset} disabled={busy}>
        <legend>열 선택</legend>
        <div className={e.columns}>{lists[kind].map(c => <label key={c}>
          <input type="checkbox" checked={fields.includes(c)} onChange={() => select(toggle(fields,c))} />{c}
        </label>)}</div>
      </fieldset>
      <SelectField label="파일 형식" disabled={busy} value={format} onChange={e => setFormat(e.target.value)}>
        <option value="xlsx">엑셀 (.xlsx)</option><option value="csv">CSV (.csv)</option>
      </SelectField>
      <p className={s.muted}>인증 정보와 첨부 파일은 제외됩니다.{format === 'csv' && ' 번호 앞의 0을 유지하려면 엑셀을 선택하세요.'}</p>
      <Reconfirm />
      {error && <Alert className={s.error}>{error}</Alert>}
      <DialogActions><Button type="submit" disabled={!ids.length || !columns.length} loading={busy}>{ids.length}행 다운로드</Button></DialogActions>
    </form>}
  </Dialog>
}
