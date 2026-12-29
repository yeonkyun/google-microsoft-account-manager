import { useSession } from '../../app/Session'
import { TextField } from './Field'
import s from './Page.module.css'

export function Reconfirm() {
  const { demo } = useSession()
  return demo ? <p className={s.muted}>체험용 화면에서는 본인 확인을 가상으로 처리합니다.</p>
    : <TextField label="운영자 비밀번호 재확인" type="password" name="password" autoComplete="current-password" required />
}
