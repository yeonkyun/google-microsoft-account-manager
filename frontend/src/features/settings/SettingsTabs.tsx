import { NavLink } from '../../app/links'
import s from '../../shared/ui/Page.module.css'

export function SettingsTabs({description}:{description:string}) {
  return <>
    <div><h1>설정</h1><p className={s.muted}>{description}</p></div>
    <nav className={s.tabs} aria-label="설정">
      <NavLink to="/settings/platforms">플랫폼</NavLink>
      <NavLink to="/settings/channels">연락 채널</NavLink>
      <NavLink to="/settings/reminders">알림</NavLink>
      <NavLink to="/activity">열람 기록</NavLink>
    </nav>
  </>
}
