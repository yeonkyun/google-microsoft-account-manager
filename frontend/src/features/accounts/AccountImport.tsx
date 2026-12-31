import { useState } from 'react'
import { useLocation } from 'react-router'
import { Link } from '../../app/links'
import { usePlatform } from '../../app/Platform'
import { useSave } from '../../app/useSave'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { DataTable } from '../../shared/ui/DataTable'
import { SelectField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { TablePagination } from '../../shared/ui/TablePagination'
import { mapAccounts, parseTable, type Preview, readFile } from './import'
import { fields } from './model'

const blocked = /비밀|암호|인증|토큰|otp|password|secret|token|2fa|cookie/i

export function AccountImport() {
  const { options, platform } = usePlatform()
  const { search } = useLocation()
  const { save, busy, error, clear } = useSave()
  const [source, setSource] = useState<string | File>('')
  const [platformId, select] = useState(platform.id)
  const [table, setTable] = useState<string[][]>([])
  const [header, setHeader] = useState(true)
  const [mapping, setMapping] = useState<number[]>([])
  const [rows, setRows] = useState<Preview[]>([])
  const [choices, choose] = useState<Record<string, number>>({})
  const [message, warn] = useState('')
  const [done, finish] = useState(false)
  const [page, move] = useState(1)
  const [reading, read] = useState(false)
  const waiting = busy || reading
  const picked = (row: Preview) => choices[row.email.toLowerCase()] === row.id
  const selected = rows.filter(row => row.status === '신규 등록' || picked(row))
  const invalid = rows.filter(r => r.status.endsWith('오류')).length
  const added = rows.filter(r => r.status === '등록 완료').length
  const target = platform.id === platformId ? search : `?platform=${platformId}`
  const size = 8

  async function preview() {
    clear()
    warn('')
    read(true)
    try {
      const grid = table.length ? table : typeof source === 'string' ? parseTable(source) : await readFile(source)
      if (!grid.length) throw new Error('첫 시트에 값이 없습니다.')
      const first = grid[0].map(value => value.trim().toLowerCase().replaceAll(' ', ''))
      const labels = table.length ? header : !first.some(value => value.includes('@'))
      const columns = table.length ? mapping : fields.map(([key, label]) => labels
        ? first.findIndex(name => [key.toLowerCase(), label.replaceAll(' ', ''), ...(key === 'email' ? ['이메일'] : [])].includes(name))
        : key === 'email' ? first.findIndex(value => value.includes('@')) : -1)
      setTable(grid)
      setHeader(labels)
      setMapping(columns)
      const result = await save<Preview[]>('/accounts/import/preview', { platformId, rows: mapAccounts(grid, columns, labels) })
      if (result) { setRows(result); choose({}); move(1) }
    } catch (e) {
      warn(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '파일을 읽지 못했습니다. 형식과 첫 시트를 확인하세요.')
    } finally { read(false) }
  }

  async function commit() {
    const result = await save<Preview[]>('/accounts/import', { platformId, rows: selected.map(({ status, ...row }) => row) })
    if (!result) return
    const saved = new Map(result.map(row => [row.id, row]))
    setRows(rows.map(row => saved.get(row.id) || row))
    finish(true)
    choose({})
    move(1)
  }

  return <div className={s.page}>
    <div className={s.heading}>
      <HelpHeading level="h1" title="계정 가져오기">계정 정보만 가져옵니다. 기존 계정은 보관함까지 확인해 건너뜁니다.</HelpHeading>
      <div className={s.actions}>
        <Link className={s.secondary} to={`/accounts${target}`}>목록으로</Link>
        {!done && rows.length > 0 && <Button loading={busy} disabled={!selected.length} onClick={commit}>{selected.length}개 등록</Button>}
      </div>
    </div>
    {!done && <section className={s.panel}>
      <div className={s.heading}>
        <h2>{!rows.length ? '자료 선택' : `${options.find(p => p.id === platformId)?.name} 계정 (${typeof source === 'string' ? '붙여넣은 표' : source.name})`}</h2>
        {rows.length ? <Button variant="secondary" disabled={busy} onClick={() => { clear(); setRows([]) }}>열 연결 변경</Button>
          : <SelectField label="대상 플랫폼" value={platformId} disabled={waiting} onChange={e => select(e.target.value)}>
            {options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SelectField>}
      </div>
      {!rows.length && <>
        <p className={s.muted}>계정 이메일, 이름, 국가, 복구 이메일, 전화번호, 메모 열만 남기세요. 비밀번호와 인증 키는 제외하세요.</p>
        {typeof source === 'string' && <label>표 붙여넣기
          <textarea className={s.paste} value={source} disabled={waiting} spellCheck={false}
            placeholder="엑셀 또는 Google 시트에서 복사한 표를 붙여넣으세요."
            onChange={e => { setSource(e.target.value); setTable([]); warn('') }} />
        </label>}
        {table.length > 0 && <div className={s.fields}>
          <label className={s.check}>첫 행은 열 이름<input type="checkbox" checked={header} disabled={waiting}
            onChange={e => { setHeader(e.target.checked); setMapping([]) }} /></label>
          {fields.map(([key, label], i) => <SelectField key={key} label={label} value={mapping[i] ?? -1} disabled={waiting}
            onChange={e => setMapping(fields.map((_, j) => j === i ? Number(e.target.value) : mapping[j] ?? -1))}>
            <option value={-1}>{i ? '건너뛰기' : '열 선택'}</option>
            {table[0].map((title, j) => ({ title, col: j })).map(({ col, title }) =>
              <option key={col} value={col} disabled={header && blocked.test(title)}>{col+1}열 {header && title.slice(0,32)}</option>)}
          </SelectField>)}
        </div>}
        <div className={s.heading}>
          <label>파일 업로드 (XLSX 첫 시트 또는 UTF-8 CSV)
            <input className={s.file} type="file" accept=".xlsx,.csv" disabled={waiting}
              onChange={e => { setSource(e.target.files?.[0] || ''); setTable([]); warn('') }} />
          </label>
          <div className={s.actions}>
            {typeof source !== 'string' && <Button variant="secondary" disabled={waiting}
              onClick={() => { setSource(''); setTable([]); warn('') }}>붙여넣기로 전환</Button>}
            <Button disabled={!source} loading={waiting} onClick={preview}>미리보기</Button>
          </div>
        </div>
      </>}
    </section>}
    {(error || message) && <Alert className={s.error}>{error?.message || message}</Alert>}
    {!!rows.length && <DataTable title={done ? '가져오기 결과' : '등록 미리보기'}
      description={done ? `${added}개 등록, ${rows.length-added-invalid}개 건너뜀, 오류 ${invalid}개`
        : `신규 ${selected.length}개, 제외 ${rows.length-selected.length}개 (오류 ${invalid}개 포함)`}
      rows={rows.slice((page-1)*size,page*size)}
      columns={[
        { header:'행', min:48, max:82, align:'center', cell:r => r.id },
        { header:'계정 이메일', min:198, max:368, cell:r => r.email || '누락' },
        { header:'복구 이메일', min:207, max:344, cell:r => r.recoveryEmail || '—' },
        { header:'전화번호', min:137, max:223, cell:r => r.phone || '—' },
        { header:'이름', min:106, max:170, cell:r => r.name || '—' },
        { header:'국가', min:71, max:204, align:'center', cell:r => r.country || '—' },
        { header:'처리 결과', min:137, max:186, align:'center', cell:r =>
          r.status === '중복' && !done ? <label>{r.id}행 사용 (중복) <input aria-label={`${r.id}행 사용`} type="radio"
            name={`select-${r.email.toLowerCase()}`} checked={picked(r)} disabled={busy}
            onChange={() => choose({ ...choices, [r.email.toLowerCase()]: r.id })} /></label>
            : <span className={r.status.endsWith('오류') ? s.error : r.status.startsWith('이미') || r.status === '중복' ? s.muted : s.success}>{r.status}</span> },
      ]}
      footer={<TablePagination page={page} size={size} totalElements={rows.length} onPageChange={move} />}
    />}
  </div>
}
