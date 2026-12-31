import { ApiError, type Transport } from '../shared/http/request'
import type { Platform } from '../app/Platform'
import { iconHint, isPlatformIcon } from '../features/settings/platformIcon'
import type { Account, Search } from '../features/accounts/model'
import { createAccounts, editAccount, searchAccounts } from './accounts'
import { importAccounts, type ImportRequest } from './import'
import { createProfiles, profilesRequest } from './profiles'
import { archiveInfo, changeArchive } from './archive'
import { type AccountDetail, fields, statuses } from '../features/accounts/model'
import { createActivity } from './activity'
import type { Channel } from '../features/settings/channels'
import { createChannels, saveChannel } from './channels'
import { createBuyers, projectBuyers } from './buyers'
import type { Enrollment } from '../features/buyers/model'
import { enroll } from './enrollment'
import { transactionLog } from './transactions'
import { tasks } from './tasks'
import { exportRows } from './export'
import type { ExportRequest } from '../shared/spreadsheet'
import { addReceipt, type ReceiptInput } from './receipts'
import { createCharges,recordCharge } from './costs'
import { estimate,type Rate } from '../features/cash/costs'
import { refund, type RefundInput } from './refund'
import { adjust, type AdjustmentInput } from './adjustments'
import { renew, type RenewalInput } from './renewals'
import { type Correction, editTerm, stillInUse } from './terms'
import { type ProfileInput, saveProfile } from './contacts'
import { createGroups, projectGroups, saveGroup } from './groups'
import { type Family, type MemberChange, occupied } from '../features/groups/model'
import { saveMember } from './members'
import { invitationPrice } from '../features/buyers/invitation'
import { createFiles } from './files'
import { createPlans, savePlan } from './plans'
import { defaults, saveReminder } from './reminders'
import { createSubscriptions, projectSubscriptions, saveSubscription } from './subscriptions'
import { type RenewalMessage, templateError } from '../features/settings/renewalMessage'
import type { Reminder } from '../features/settings/reminders'
import type { Plan, SubscriptionInput } from '../features/subscriptions/model'

import { saveStaff, teamExample } from './seats'
import type { StaffInput } from '../features/subscriptions/seats'

export function createDemo(example?:'send'|'accept'): Transport {
  let signedIn = true
  const accounts = createAccounts(128)
  const profiles = createProfiles(accounts)
  const plans = createPlans()
  const contracts = createSubscriptions()
  const families = createGroups(contracts)
  if (example) teamExample(plans,contracts,example)
  const archived = createAccounts(2)
  archived.forEach((a,i) => {
    a.id = `archive-${i}`
    a.email = `old.0${i+1}@example.invalid`
    a.positions = []
    a.archivedAt = new Date(Date.now() - (15 + i*45)*60000).toISOString()
  })
  accounts.push(...archived)
  const audit = createActivity(accounts)
  const channels = createChannels()
  const buyers = createBuyers(families,projectSubscriptions(contracts,accounts,plans))
  const files = createFiles(audit)
  const charges = createCharges(projectSubscriptions(contracts,accounts,plans))
  const rates = new Map<string,Rate & {platformId:string}>()
  const once = transactionLog()
  let confirmation = ''
  const platforms:Platform[] = [{ id: 'google', name: 'Google' }, { id: 'microsoft', name: 'Microsoft' }]
  const messages = new Map<string,RenewalMessage>()
  const rules = platforms.flatMap(p => defaults(p.id))
  return async (path, body, method,key) => {
    if (path === '/session/login') return { state: 'verify' }
    if (path === '/session/verify') signedIn = true
    if (path === '/session/logout') { signedIn = false; confirmation = '' }
    if (path === '/session/confirm' && signedIn) {
      const { action, target } = body as { action:string; target:string }
      confirmation = `${action}/${target}`
      return { confirmed:true }
    }
    if (path.startsWith('/session')) return { state: signedIn ? 'active' : 'anonymous', name: '운영자' }
    if (!signedIn) throw new ApiError('AUTH_REQUIRED', '다시 로그인해 주세요.', 401)
    const url = new URL(path, 'https://orbit.invalid')
    const message = /^\/platforms\/([^/]+)\/renewal-message$/.exec(url.pathname)
    if (message) {
      const id = message[1]
      if (!platforms.some(p => p.id === id)) throw new ApiError('PLATFORM_NOT_FOUND','플랫폼을 찾을 수 없습니다.',404)
      const current = messages.get(id) || {template:null,version:0}
      if (!body) return {...current}
      const {template,version} = body as RenewalMessage
      if (typeof template !== 'string' || templateError(template) || !Number.isInteger(version) || version < 0) {
        throw new ApiError('INVALID_TEMPLATE','안내문 내용과 변수를 확인하세요.',400)
      }
      if (version !== current.version) throw new ApiError('VERSION_CONFLICT','다른 화면에서 안내문이 변경됐습니다.',409)
      const saved = {template,version:version+1}
      messages.set(id,saved)
      audit.record(id,id,'연장 안내문','수정')
      return {...saved}
    }
    const change = /^\/buyers\/([^/]+)\/adjustments$/.exec(url.pathname)
    if (change && body) return once(path,key,body,() => {
      const buyer = buyers.find(b => b.id === change[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const result = adjust(buyer,body as AdjustmentInput)
      audit.record(buyer.platformId,buyer.id,'초대 차액','처리')
      return result
    })
    const returns = /^\/buyers\/([^/]+)\/refunds$/.exec(url.pathname)
    if (returns && body) return once(path,key,body,() => {
      const buyer = buyers.find(b => b.id === returns[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const saved = refund(buyer,body as RefundInput)
      audit.record(buyer.platformId,saved.id,'환불','처리')
      return saved
    })
    const payment = /^\/buyers\/([^/]+)\/payments$/.exec(url.pathname)
    if (payment && body) return once(path,key,body,() => {
      const buyer = buyers.find(b => b.id === payment[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const saved = addReceipt(buyer,body as ReceiptInput)
      audit.record(buyer.platformId,saved.id,'입금','paymentId' in (body as ReceiptInput) ? '연결':'확인')
      return saved
    })
    const profile = /^\/buyers\/([^/]+)\/profile$/.exec(url.pathname)
    if (profile && body) {
      const buyer = buyers.find(b => b.id === profile[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const saved = saveProfile(buyer,channels,body as ProfileInput)
      audit.record(buyer.platformId,buyer.id,'구매자 정보','수정')
      return saved
    }
    if (url.pathname === '/buyers' && !body) {
      return projectBuyers(buyers,families,channels,url.searchParams.get('platformId'))
    }
    if (/^\/channels(\/[^/]+)?$/.test(url.pathname)) {
      if (!body) return structuredClone(channels)
      return saveChannel(channels,url.pathname.split('/')[2],body as Channel)
    }
    const subscriptions = projectSubscriptions(contracts, accounts, plans)
    if (path === '/exports' && body) {
      const input = body as ExportRequest
      const approved = confirmation
      confirmation = ''
      const result = exportRows(input,approved,accounts,subscriptions,
        projectBuyers(buyers,families,channels,input.platformId),charges)
      audit.record(input.platformId,`${input.ids.length}건`,input.kind,'내보내기')
      return result
    }
    if (url.pathname === '/tasks') {
      const id = url.searchParams.get('platformId')
      const matches = (item:{platformId:string}) => item.platformId === id
      return tasks(accounts.filter(matches),subscriptions.filter(matches),
        projectBuyers(buyers,families,channels,id),rules.filter(matches),charges.filter(matches))
    }
    if (url.pathname === '/rates') {
      if (!body) return structuredClone([...rates.values()].filter(r => r.platformId === url.searchParams.get('platformId')))
      const rate = body as Rate & {platformId:string}
      if (!platforms.some(p => p.id === rate.platformId) || rate.currency === 'KRW' || estimate('1',rate.currency,rate) === null) {
        throw new ApiError('INVALID_RATE','환율, 고시 단위와 기준일을 확인하세요.',400)
      }
      rates.set(`${rate.platformId}/${rate.currency}`,structuredClone(rate))
      audit.record(rate.platformId,rate.currency,'예상 환율','저장')
      return structuredClone(rate)
    }
    if (url.pathname === '/charges') {
      if (!body) return structuredClone(charges.filter(c => c.platformId === url.searchParams.get('platformId')))
      return once(path,key,body,() => {
        const saved = recordCharge(charges,subscriptions,contracts,body)
        audit.record(saved.platformId,saved.id,'구독비',saved.won === null ? '결제 기록':'확정')
        return saved
      })
    }
    const groups = projectGroups(families,accounts,subscriptions)
    const correction = /^\/buyers\/([^/]+)\/terms$/.exec(url.pathname)
    if (correction && body) {
      const buyer = buyers.find(b => b.id === correction[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const result = editTerm(buyer,groups,body as Correction)
      audit.record(buyer.platformId,buyer.id,'약정 기간','변경')
      return result
    }
    const renewal = /^\/buyers\/([^/]+)\/renewals$/.exec(url.pathname)
    if (renewal && body) return once(path,key,body,() => {
      const buyer = buyers.find(b => b.id === renewal[1])
      if (!buyer) throw new ApiError('NOT_FOUND','구매자를 찾을 수 없습니다.',404)
      const saved = renew(buyer,groups,body as RenewalInput)
      audit.record(buyer.platformId,saved.orderId,'구매자 연장','확정')
      return saved
    })
    if (path === '/enrollments' && body) return once(path,key,body,() => {
      const input = body as Enrollment
      const saved = enroll(buyers,channels,families,groups,input)
      audit.record(input.platformId,saved.id,'구매자',saved.unassigned ? '미배정 입금':'신청 등록')
      return saved
    })
    const staff = /^\/subscriptions\/([^/]+)\/team$/.exec(url.pathname)
    if (staff && body) {
      const item = contracts.find(c => c.id === staff[1] && c.workspaceName)
      if (!item) throw new ApiError('NOT_FOUND','워크스페이스를 찾을 수 없습니다.',404)
      if (!accounts.some(a => a.id === item.accountId)) throw new ApiError('DELETED','삭제된 계정입니다.',409)
      const saved = saveStaff(item,body as StaffInput)
      audit.record(item.platformId,item.id,'팀 구성원','명단 변경')
      return saved
    }
    const member = /^\/groups\/([^/]+)\/members$/.exec(url.pathname)
    if (member && body) {
      const family = families.find(g => g.id === member[1])
      if (!family) throw new ApiError('NOT_FOUND','그룹을 찾을 수 없습니다.',404)
      if (!accounts.some(a => a.id === family.accountId)) throw new ApiError('DELETED','삭제된 계정입니다.',409)
      const input = body as MemberChange
      if (input.status === 'released' && input.id && stillInUse(buyers,input.id)) {
        throw new ApiError('LIVE_TERM','남은 이용 기간이 있습니다. 이 자리의 구독을 모두 확인하세요.',409)
      }
      const saved = saveMember(family,input,families)
      if (saved.buyerId && input.status === 'sent' && input.sentOn && saved.events.filter(e => e.sentOn).length === 1) {
        const buyer = buyers.find(b => b.id === saved.buyerId)
        if (buyer) {
          for (const term of buyer.terms) {
            if (term.memberId !== saved.id || !term.quote || term.canceled) continue
            term.adjustment = invitationPrice(term.quote,input.sentOn,subscriptions.find(s => s.id === term.subscriptionId))
          }
          buyer.version++
        }
      }
      audit.record(family.platformId,saved.id,'초대 상태',saved.status === 'released' ? '자리 반환':'기록')
      return saved
    }
    if (/^\/groups(\/[^/]+)?$/.test(url.pathname)) {
      if (!body) return structuredClone(groups.filter(g => g.platformId === url.searchParams.get('platformId')))
      const item = saveGroup(families,accounts,subscriptions,buyers,url.pathname.split('/')[2],body as Family)
      audit.record(item.platformId,item.id,'가족 그룹',method === 'PATCH' ? '수정':'등록')
      return item
    }
    const file = /^\/subscriptions\/([^/]+)\/files(?:\/([^/]+)\/(preview|download))?$/.exec(path)
    if (file) {
      const sub = subscriptions.find(s => s.id === file[1])
      if (!sub || sub.deleted) throw new ApiError('NOT_FOUND','구독이 없습니다.',404)
      return files.request(sub.platformId,sub.id,body,file[2],file[3])
    }
    if (url.pathname === '/account-options') return accounts
      .filter(a => a.platformId === url.searchParams.get('platformId') && !a.archivedAt)
      .map(({ id,email,accountStatus }) => ({ id,email,accountStatus }))
    if (body && /^\/subscriptions(\/[^/]+)?$/.test(url.pathname)) {
      const item = saveSubscription(contracts,accounts,plans,charges,url.pathname.split('/')[2],body as SubscriptionInput)
      audit.record(item.platformId,item.id,'계정 구독',method === 'PATCH' ? '수정':'등록')
      return item
    }
    if (url.pathname === '/subscriptions' && !body) {
      return structuredClone(subscriptions.filter(row => row.platformId === url.searchParams.get('platformId')))
    }
    if (url.pathname.split('/')[1] === 'reminders') {
      if (!body) return structuredClone(rules.filter(r => r.platformId === url.searchParams.get('platformId')))
      const item = saveReminder(rules,url.pathname.split('/')[2],body as Reminder)
      audit.record(item.platformId,item.id,'알림',method === 'PATCH' ? '수정':'등록')
      return structuredClone(item)
    }
    if (url.pathname.split('/')[1] === 'plans') {
      if (!body) return structuredClone(plans.filter(p => p.platformId === url.searchParams.get('platformId')))
      const input = body as Plan
      if (input.reminderIds?.some(id => !rules.some(r => r.id === id && r.platformId === input.platformId && r.kind !== 'buyer'))) {
        throw new ApiError('INVALID_REMINDER','연결할 구독 알림을 확인하세요.',400)
      }
      if (!platforms.some(p => p.id === input.platformId)) throw new ApiError('NOT_FOUND','플랫폼을 확인하세요.',404)
      const item = savePlan(plans,url.pathname.split('/')[2],input)
      audit.record(item.platformId,item.id,'요금제',method === 'PATCH' ? '수정':'등록')
      return item
    }
    if (url.pathname === '/activity') return structuredClone(audit.events.filter(row => row.platformId === url.searchParams.get('platformId')))
    const copy = /^\/accounts\/([^/]+)\/copy$/.exec(path)
    if (copy && body) {
      const account = accounts.find(row => row.id === copy[1])
      const field = fields.find(([key]) => key === (body as { field:string }).field)
      if (!account || !field) throw new ApiError('INVALID_FIELD', '기록할 항목을 확인하세요.', 400)
      audit.record(account.platformId,account.id,field[1],'복사')
      return { recorded:true }
    }
    const history = {subscriptions,families,buyers,charges}
    if (url.pathname === '/archive') return accounts
      .filter(a => a.platformId === url.searchParams.get('platformId') && a.archivedAt).map(a => archiveInfo(a,history))
    const action = /^\/accounts\/([^/]+)\/(archive|restore|erase)$/.exec(path)
    if (action && body) {
      const confirmed = confirmation === `${action[2]}/${action[1]}`
      confirmation = ''
      const target = accounts.find(row => row.id === action[1])
      const result = changeArchive(accounts, profiles, action[1], action[2], (body as Account).version, confirmed, history)
      if (action[2] === 'erase') files.removeFor(new Set(contracts.filter(s => s.accountId === result.id).map(s => s.id)))
      if (target) audit.record(target.platformId, target.id,'관리 계정', action[2] === 'erase' ? '삭제' : action[2] === 'restore' ? '복원' : '보관')
      return result
    }
    if (url.pathname.split('/')[1] === 'profiles') {
      const result = profilesRequest(profiles, accounts, url, body)
      if (!Array.isArray(result)) {
        const profile = profiles.get(result.id)
        if (profile) audit.record(profile.platformId, profile.id,'프로필', method === 'PUT' ? '배치' : '등록')
      }
      return result
    }
    if (path === '/accounts/search') return searchAccounts(accounts, body as Search)
    if (path === '/accounts/import' || path === '/accounts/import/preview') {
      const input = body as ImportRequest
      const result = importAccounts(accounts, input, path.endsWith('/preview'))
      const count = result.filter(row => row.status === '등록 완료').length
      if (count) audit.record(input.platformId,`${count}개`,'관리 계정','가져오기')
      return result
    }
    if (path === '/accounts' || /^\/accounts\/[^/]+$/.test(path)) {
      const id = path.split('/')[2]
      if (body) {
        const saved = editAccount(accounts, id, body as Partial<Account>)
        audit.record(saved.platformId, saved.id,'관리 계정', id ? '수정' : '등록')
        if (Object.hasOwn(body,'accountStatus') && (id || saved.checkedAt)) {
          audit.record(saved.platformId,saved.id,'계정 상태',statuses[saved.accountStatus])
        }
        return saved
      }
      const found = accounts.find(row => row.id === id)
      if (!found) throw new ApiError('ACCOUNT_NOT_FOUND', '계정을 찾을 수 없습니다.', 404)
      audit.record(found.platformId,found.id,'관리 계정','조회')
      const group = families.find(g => g.accountId === found.id)
      const family = group ? {
        id:group.id,name:group.name,extra:group.extra,
        members:occupied(group).map(({id,slot,label,status,buyerId}) => ({
          id,slot,label,status,buyerId,number:buyers.find(b => b.id === buyerId)?.number,
        })),
      } : null
      const workspaces = subscriptions.filter(s => s.accountId === found.id && s.plan.workspace)
        .map(s => ({id:s.id,name:s.workspaceName,people:s.team?.length ?? 0}))
      return structuredClone({ ...found,family,workspaces } satisfies AccountDetail)
    }
    if (path === '/platforms' && !body) return structuredClone(platforms)
    if (path === '/platforms' || path.startsWith('/platforms/')) {
      const input = body as Platform
      const name = input.name.trim()
      if (input.icon != null && input.icon !== '' && !isPlatformIcon(input.icon)) {
        throw new ApiError('INVALID_ICON',iconHint,400)
      }
      const current = method === 'PATCH' ? platforms.find(item => item.id === path.split('/')[2]) : undefined
      if (platforms.some(item => item !== current && item.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError('PLATFORM_DUPLICATE', '이미 등록한 플랫폼입니다.', 409)
      }
      const saved:Platform = current || { id: crypto.randomUUID(), name }
      if (!current) {
        platforms.push(saved)
        rules.push(...defaults(saved.id))
      }
      saved.name = name
      if (input.icon != null) saved.icon = input.icon || null
      audit.record(saved.id,saved.id,'플랫폼',current ? '수정':'등록')
      return { ...saved }
    }
    throw new ApiError('NOT_FOUND', '요청을 찾을 수 없습니다.', 404)
  }
}
