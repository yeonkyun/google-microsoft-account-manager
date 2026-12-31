import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Alert, ToastScope } from '../shared/ui/Alert'
import { Button } from '../shared/ui/Button'
import s from '../shared/ui/Page.module.css'

const meta = preview.meta({title:'Orbit/Alert'})
const examples = [
  ['입력','플랫폼 이름을 입력하세요.'],
  ['파일','아이콘 파일을 한 개만 선택하세요.'],
  ['연결','서버에 연결할 수 없습니다.'],
]

function Sample() {
  const [errors,setErrors] = useState<string[]>([])
  return <ToastScope>
    <section className={s.panel}>
      <h2>오류 알림</h2>
      <div className={s.actions}>
        {examples.map(([label,text]) => <Button key={label} variant="secondary"
          disabled={errors.includes(text)} onClick={() => setErrors([...errors,text])}>{label} 오류</Button>)}
        <Button onClick={() => setErrors([])}>초기화</Button>
      </div>
      {errors.map(text => <Alert className={s.error} key={text}>{text}</Alert>)}
    </section>
  </ToastScope>
}

export const Stack = meta.story({name:'겹쳐 쌓이는 오류 알림', render:() => <Sample />})
