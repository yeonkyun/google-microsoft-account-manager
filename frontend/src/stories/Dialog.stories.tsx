import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Button } from '../shared/ui/Button'
import { Dialog, DialogActions } from '../shared/ui/Dialog'
import { Demo } from './Demo'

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
        <DialogActions />
      </Dialog>}
      <DialogActions />
    </Dialog>}
  </>
}

export const Edit = meta.story({
  name:'입력창의 취소와 저장', parameters:{layout:'fullscreen'}, render:() => <Demo path="/profiles" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'프로필 추가'}))
  },
})
export const Nested = meta.story({name:'겹쳐 열린 조회창의 닫기', render:() => <Example />})
