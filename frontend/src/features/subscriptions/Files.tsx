import { Alert, Retry } from '../../shared/ui/Alert'
import { Skeleton, LoadingStatus } from '../../shared/ui/Skeleton'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSave } from '../../app/useSave'
import { useSession } from '../../app/Session'
import { download } from '../../shared/download'
import { Button } from '../../shared/ui/Button'
import { Dialog, DialogActions } from '../../shared/ui/Dialog'
import { TextField } from '../../shared/ui/Field'
import { HelpHeading } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { fileTypes, validFile } from './evidence'

type Attachment = { id:string; name:string; size:number; type:string }
type Preview = { blob:Blob; name:string }

function FilePreview({ file, close }: { file:Preview; close:() => void }) {
  const [url,set] = useState('')
  useEffect(() => {
    const source = URL.createObjectURL(file.blob)
    set(source)
    return () => URL.revokeObjectURL(source)
  },[file])
  return <Dialog title="증빙 미리보기" close={close}>
    <strong>{file.name}</strong>
    {url && (file.blob.type === 'application/pdf' ?
      <object data={url} type="application/pdf" aria-label={file.name} className={s.viewer}>
        브라우저에서 PDF를 표시할 수 없습니다. 파일을 내려받아 확인하세요.
      </object>
      : <img className={s.viewer} src={url} alt={file.name} />)}
    <DialogActions />
  </Dialog>
}

export function Files({ id }: { id:string }) {
  const path = `/subscriptions/${id}/files`
  const { request, demo } = useSession()
  const { data, isPending, error, refetch } = useQuery({
    queryKey:['files',id], queryFn:() => request<Attachment[]>(path),
  })
  const { save, busy, error:failure, clear } = useSave()
  const [adding,open] = useState(false)
  const [file,select] = useState<File>()
  const [preview,show] = useState<Preview>()
  const [search,filter] = useState('')
  const [message,warn] = useState('')
  const [reading,read] = useState(false)
  const query = search.trim().normalize().toLowerCase()
  const rows = data?.filter(item => item.name.normalize().toLowerCase().includes(query)) || []
  async function choose(next?:File) {
    if (busy || reading) return
    clear()
    warn('')
    select(undefined)
    if (!next) return
    read(true)
    try {
      if (await validFile(next)) select(next)
      else warn('파일 형식 또는 크기를 확인하세요.')
    } catch { warn('파일을 읽지 못했습니다.') }
    finally { read(false) }
  }
  async function upload() {
    if (!file) return
    const body = new FormData()
    body.set('file',file)
    if (await save(path,body)) {
      select(undefined)
      filter('')
      open(false)
    }
  }
  async function fetchFile(item:Attachment, mode:'preview'|'download') {
    warn('')
    read(true)
    try {
      const blob = await request<Blob>(`${path}/${item.id}/${mode}`)
      if (!fileTypes.includes(blob.type) || item.type !== blob.type || item.size !== blob.size ||
        !await validFile(new File([blob],item.name,{ type:blob.type }))) {
        warn('파일 정보가 일치하지 않습니다. 목록을 다시 확인하세요.')
        return
      }
      if (mode === 'preview') show({blob,name:item.name})
      else download(blob,item.name)
    } catch { warn('파일을 열 수 없습니다. 접근 권한을 확인하세요.') }
    finally { read(false) }
  }
  return <section className={s.scrollPanel}>
    <div className={s.heading}>
      <HelpHeading title={data ? `증빙 파일 ${data.length}개`:'증빙 파일'}>현재 구독에 첨부됩니다. 목록 내보내기에는 포함되지 않습니다.</HelpHeading>
      <Button variant="secondary" disabled={reading} onClick={() => { open(true); void choose() }}>파일 업로드</Button>
    </div>
    {demo && <p className={s.muted}>가상 자료만 사용하세요. 체험용 파일은 새로고침하면 사라집니다.</p>}
    {error && <Retry message="첨부 목록을 불러오지 못했습니다." onClick={() => refetch()}>목록 다시 불러오기</Retry>}
    {isPending && <>
      <LoadingStatus>파일 목록을 확인합니다.</LoadingStatus>
      <div className={s.heading}><Skeleton width="45%" /><Skeleton width={132} height={40} /></div>
    </>}
    {!!data?.length && <TextField label="파일명 검색" type="search" value={search} onChange={e => filter(e.target.value)} />}
    {data && !rows.length && <p className={s.muted}>{search ? '검색 결과가 없습니다.':'첨부한 파일이 없습니다.'}</p>}
    {rows.map(item => <div className={s.heading} key={item.id}>
      <div><strong>{item.name}</strong><p className={s.muted}>{Math.ceil(item.size/1024)} KB</p></div>
      <div className={s.actions}>
        <Button size="small" variant="secondary" disabled={reading} onClick={() => fetchFile(item,'preview')}>미리보기</Button>
        <Button size="small" variant="soft" disabled={reading} onClick={() => fetchFile(item,'download')}>다운로드</Button>
      </div>
    </div>)}
    {message && !adding && <Alert className={s.error}>{message}</Alert>}
    {adding && <Dialog title="증빙 파일 추가" busy={busy || reading}
      close={() => { warn(''); select(undefined); open(false) }}>
      <label className={s.drop} onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); void choose(e.dataTransfer.files[0]) }}>
        파일을 끌어오거나 선택하세요. PDF, JPG, PNG (최대 10 MB)
        <span>{file ? '파일 변경':'파일 선택'}</span>
        <input type="file" className={s.file} accept={fileTypes.join(',')} disabled={busy || reading}
          onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {file && <div className={s.heading}>
        <strong>{file.name}</strong><Button size="small" variant="soft" onClick={() => show({blob:file,name:file.name})}>선택 파일 보기</Button>
      </div>}
      {(message || failure) && <Alert className={s.error}>{message || failure?.message}</Alert>}
      <DialogActions><Button disabled={!file || reading} loading={busy} onClick={upload}>업로드</Button></DialogActions>
    </Dialog>}
    {preview && <FilePreview file={preview} close={() => show(undefined)} />}
  </section>
}
