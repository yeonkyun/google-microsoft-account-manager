// Lucian UX/UI Prompt #432 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#432
// Lucian UX/UI Prompt #032 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#032
import { useRef, useState } from 'react'
import { PlatformIcon } from '../../app/Platform'
import { Button } from '../../shared/ui/Button'
import { Help } from '../../shared/ui/Help'
import s from '../../shared/ui/Page.module.css'
import { iconHint } from './platformIcon'
import styles from './Platforms.module.css'

type Props = {
  id:string; name:string; icon:string; fileName:string
  progress?:number; busy:boolean; select:(files:FileList) => void; remove:() => void
}

export function IconDrop({id,name,icon,fileName,progress,busy,select,remove}:Props) {
  const file = useRef<HTMLInputElement>(null)
  const [over,setOver] = useState(false)
  const reading = progress !== undefined
  return <>
    <div className={s.withHelp}>플랫폼 아이콘<Help label="플랫폼 아이콘">{iconHint}</Help></div>
    <fieldset className={styles.drop} aria-label="플랫폼 아이콘" aria-busy={reading} data-over={over || undefined}
      onDragOver={e => {
        e.preventDefault()
        if (!busy && e.dataTransfer.types.includes('Files')) {
          e.dataTransfer.dropEffect = 'copy'
          setOver(true)
        }
      }}
      onDragLeave={e => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setOver(false) }}
      onDrop={e => { e.preventDefault(); setOver(false); select(e.dataTransfer.files) }}>
      <svg className={styles.dash} aria-hidden="true"><rect width="100%" height="100%" rx="11" /></svg>
      <span className={styles.art} key={fileName} data-done={!reading && !!fileName}>
        {reading || fileName ? <svg className={styles.ring} viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r="28" pathLength="1" strokeDasharray="1" strokeDashoffset={1-(progress ?? 1)} />
        </svg> : null}
        {icon || id || name.trim() ? <PlatformIcon id={id} name={name} icon={icon} preview /> :
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
          </svg>}
      </span>
      <span role="status" className={styles.caption} title={fileName || undefined}>
        {over ? '여기에 놓으세요' : reading ? '이미지 확인 중' : fileName || 'PNG 또는 JPG를 끌어 놓으세요'}
      </span>
      <input type="file" ref={file} hidden aria-label="플랫폼 아이콘 파일" accept="image/png,image/jpeg" disabled={busy}
        onChange={e => { if (e.currentTarget.files) select(e.currentTarget.files); e.currentTarget.value = '' }} />
      <div className={s.actions}>
        <Button variant="secondary" size="small" className={styles.choose} disabled={busy} onClick={() => file.current?.click()}>
          {icon ? '아이콘 변경':'아이콘 선택'}
        </Button>
        {icon && <Button variant="soft" size="small" disabled={busy} aria-label="아이콘 제거" onClick={remove}>제거</Button>}
      </div>
    </fieldset>
  </>
}
