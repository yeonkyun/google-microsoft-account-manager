import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Button } from '../shared/ui/Button'
import { Dialog } from '../shared/ui/Dialog'

const meta = preview.meta({title:'Orbit/Dialog'})
const emails = Array.from({length:12},(_,i) => `orbit.${String(i+1).padStart(3,'0')}@example.invalid`)

function Example() {
  const [opened,open] = useState(false)
  const [columns,show] = useState(false)
  return <>
    <Button onClick={() => open(true)}>선택한 계정 확인</Button>
    {opened && <Dialog title="내보낼 계정 목록과 항목 확인" close={() => open(false)}>
      {emails.map(email => <p key={email}>{email}</p>)}
      <Button onClick={() => show(true)}>내보낼 항목 보기</Button>
      {columns && <Dialog title="선택한 계정의 내보내기 항목" close={() => show(false)}>
        <p>계정 이메일, 국가, 상태</p>
      </Dialog>}
    </Dialog>}
  </>
}

export const Nested = meta.story({name:'긴 제목과 겹쳐 열린 창', render:() => <Example />})
