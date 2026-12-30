import type {Account} from './model'
import s from '../../shared/ui/Page.module.css'

export function AccountCaption({account,profile}:{account:Account;profile?:string}) {
  const {positions,plans} = account
  const position = positions.find(p => p.id === profile) ?? positions[0]
  return <span className={s.caption}>
    <span>{position?.name || '미배정'} · {plans[0]?.name || '구독 없음'}</span>
    {plans.length > 1 && <b>+{plans.length-1}</b>}
  </span>
}
