import { Route, Routes } from 'react-router'
import { Link, Navigate } from './links'
import {lazy,Suspense,useState} from 'react'
import {RouteBoundary} from './RouteBoundary'
import {Search,SearchBox} from '../features/dashboard/Search'
import logout from '../shared/ui/icons/logout.svg'
import { useSession } from './Session'
import { PlatformScope, PlatformSelect } from './Platform'
import activity from '../shared/ui/icons/activity.svg'
import accounts from '../shared/ui/icons/accounts.svg'
import profiles from '../shared/ui/icons/profiles.svg'
import subscriptions from '../shared/ui/icons/subscriptions.svg'
import plans from '../shared/ui/icons/plans.svg'
import { Buyers } from '../features/buyers/Buyers'
import { Expiring } from '../features/buyers/Expiring'
import { Bell,TaskList } from '../features/dashboard/TaskList'
import { Dashboard } from '../features/dashboard/Dashboard'
import cash from '../shared/ui/icons/cash.svg'
import { Offer } from '../features/buyers/Offer'
import buyers from '../shared/ui/icons/buyers.svg'
import groups from '../shared/ui/icons/groups.svg'
import { type Destination, Menu, Navigation } from './Navigation'
import styles from './Navigation.module.css'

const ReminderSettings = lazy(() => import('../features/settings/ReminderSettings').then(m => ({default:m.ReminderSettings})))
const Channels = lazy(() => import('../features/settings/ChannelSettings').then(m => ({default:m.Channels})))
const Platforms = lazy(() => import('../features/settings/Platforms').then(m => ({default:m.Platforms})))
const ActivityLog = lazy(() => import('../features/settings/Activity').then(m => ({default:m.ActivityLog})))
const AccountList = lazy(() => import('../features/accounts/AccountList').then(m => ({default:m.AccountList})))
const AccountImport = lazy(() => import('../features/accounts/AccountImport').then(m => ({default:m.AccountImport})))
const Archive = lazy(() => import('../features/accounts/Archive').then(m => ({default:m.Archive})))
const AccountForm = lazy(() => import('../features/accounts/AccountPage').then(m => ({default:m.AccountForm})))
const AccountPage = lazy(() => import('../features/accounts/AccountPage').then(m => ({default:m.AccountPage})))
const SubscriptionEditor = lazy(() => import('../features/subscriptions/SubscriptionEditor').then(m => ({default:m.SubscriptionEditor})))
const SubscriptionDetail = lazy(() => import('../features/subscriptions/Subscriptions').then(m => ({default:m.SubscriptionDetail})))
const Subscriptions = lazy(() => import('../features/subscriptions/Subscriptions').then(m => ({default:m.Subscriptions})))
const PlanEditor = lazy(() => import('../features/subscriptions/Plans').then(m => ({default:m.PlanEditor})))
const Plans = lazy(() => import('../features/subscriptions/Plans').then(m => ({default:m.Plans})))
const Groups = lazy(() => import('../features/groups/Groups').then(m => ({default:m.Groups})))
const Cash = lazy(() => import('../features/cash/Cash').then(m => ({default:m.Cash})))
const BuyerPage = lazy(() => import('../features/buyers/BuyerPage').then(m => ({default:m.BuyerPage})))
const EnrollmentPage = lazy(() => import('../features/buyers/EnrollmentPage').then(m => ({default:m.EnrollmentPage})))
const Profiles = lazy(() => import('../features/accounts/Profiles').then(m => ({default:m.Profiles})))

const items: Destination[] = [
  { path: '/', title: '대시보드', short:'홈', group: '홈' },
  { path: '/buyers', title:'구매자 관리', short:'구매자', group:'홈', icon:buyers },
  { path: '/buyers/new', title:'구매자 등록', short:'등록', group:'홈' },
  { path: '/cash', title:'정산', group:'홈', icon:cash },
  { path: '/accounts', title: '계정 관리', short: '계정', icon: accounts, group: '계정 및 구독' },
  { path: '/profiles', title: '브라우저 프로필', icon: profiles, group: '계정 및 구독' },
  { path: '/subscriptions', title: '구독 관리', icon: subscriptions, group: '계정 및 구독' },
  { path: '/groups', title: '가족 그룹', icon: groups, group: '계정 및 구독' },
  { path: '/plans', title: '요금제', icon: plans, group: '계정 및 구독' },
  { path: '/settings', title: '설정', group: '운영 설정' },
  { path: '/activity', title: '열람 기록', icon: activity, group: '운영 설정' },
  { path: '/guide', title: '이용 안내', group: '운영 설정' },
]

export function App() {
  return <PlatformScope><Workspace /></PlatformScope>
}

function Workspace() {
  const [query,setQuery] = useState('')
  const session = useSession()
  return (
    <Navigation items={items} selector={<PlatformSelect />}
      tools={<>{session.demo && <span className={styles.demo}>체험용</span>}<SearchBox submit={setQuery} /><Bell /></>}
      operator={<div className={styles.operator}>
        <strong>{session.name}</strong>
        <button type="button" onClick={session.logout} aria-label="로그아웃"><img src={logout} alt="" /></button>
      </div>}>
      <RouteBoundary>
      <Suspense fallback={<p className={styles.sheet} role="status">화면을 불러오는 중입니다.</p>}>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/" element={<Dashboard />} />
        <Route path="/menu" element={<Menu items={items} logout={session.logout} />} />
        <Route path="/search" element={<Search query={query} />} />
        <Route path="/buyers" element={<Buyers />} />
        <Route path="/buyers/new" element={<EnrollmentPage />} />
        <Route path="/buyers/expiring" element={<Expiring />} />
        <Route path="/quotes" element={<Offer />} />
        <Route path="/buyers/:id" element={<BuyerPage />} />
        <Route path="/settings" element={<Navigate to="/settings/platforms" replace />} />
        <Route path="/settings/reminders" element={<ReminderSettings />} />
        <Route path="/settings/channels" element={<Channels />} />
        <Route path="/settings/platforms" element={<Platforms />} />
        <Route path="/activity" element={<ActivityLog />} />
        <Route path="/cash" element={<Cash />} />
        <Route path="/tasks" element={<TaskList />} />
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/subscriptions/new" element={<SubscriptionEditor />} />
        <Route path="/subscriptions/:id/edit" element={<SubscriptionEditor />} />
        <Route path="/subscriptions/:id" element={<SubscriptionDetail />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/plans/new" element={<PlanEditor />} />
        <Route path="/plans/:id/edit" element={<PlanEditor />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/groups/:id" element={<Groups />} />
        <Route path="/profiles" element={<Profiles />} />
        <Route path="/accounts" element={<AccountList />} />
        <Route path="/accounts/archive" element={<Archive />} />
        <Route path="/accounts/import" element={<AccountImport />} />
        <Route path="/accounts/new" element={<AccountForm />} />
        <Route path="/accounts/:id" element={<AccountPage />} />
        <Route path="/accounts/:id/edit" element={<AccountPage edit />} />
        <Route path="/guide" element={
          <section className={styles.sheet}>
            <h1>이용 안내</h1>
            <h2>계정과 구매자</h2>
            <p>직접 관리하는 계정을 등록하고, 구독에 초대한 사람은 구매자로 구분합니다. 같은 구매자에게 여러 연락처를 연결할 수 있습니다.</p>
            <h2>구독과 요금제</h2>
            <p>요금제에 통화와 월 이용료를 정하고, 계정별 구독에 결제일과 혜택 종료일을 기록합니다.</p>
            <h2>입금과 초대</h2>
            <p>입금과 초대를 따로 기록합니다. 초대 이메일을 나중에 받아도 입금 내역을 먼저 남길 수 있습니다.</p>
          </section>
        } />
        <Route path="*" element={
          <section className={styles.sheet}>
            <h1>페이지를 찾을 수 없습니다</h1>
            <Link to="/menu">전체 메뉴로 이동</Link>
          </section>
        } />
      </Routes>
      </Suspense>
      </RouteBoundary>
    </Navigation>
  )
}
