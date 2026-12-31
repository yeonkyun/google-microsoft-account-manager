import { PageTitle } from '../../shared/ui/PageTitle'
import type { ReactNode } from 'react'
import { NavLink } from '../../app/links'
import s from '../../shared/ui/Page.module.css'

export function SettingsTabs({action}:{action?:ReactNode}) {
  return <>
    <div className={s.settingsHeading}>
      <PageTitle />
      {action}
    </div>
    <nav className={s.tabs} aria-label="설정">
      <NavLink to="/settings/platforms">플랫폼</NavLink>
      <NavLink to="/settings/channels">연락 채널</NavLink>
      <NavLink to="/settings/reminders">알림</NavLink>
      <NavLink to="/settings/renewal-message">연장 안내문</NavLink>
      <NavLink to="/activity">열람 기록</NavLink>
    </nav>
  </>
}
