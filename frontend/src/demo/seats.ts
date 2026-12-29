import type { Contract, Plan } from '../features/subscriptions/model'
import type { StaffInput } from '../features/subscriptions/seats'
import { ApiError } from '../shared/http/request'

export function saveStaff(item:Contract,input:StaffInput) {
  const team = item.team || []
  const current = team.find(m => m.id === input.id)
  if (item.version !== input.version || (input.id && !current)) {
    throw new ApiError('VERSION_CONFLICT','워크스페이스가 변경되었습니다. 다시 확인하세요.',409)
  }
  const rest = team.filter(m => m !== current)
  if (input.remove && current) item.team = rest
  else {
    const label = input.label.trim()
    const email = input.email.trim()
    const role = input.role.trim()
    const {tierId,pending} = input
    const tier = item.tiers.find(t => t.id === tierId)
    if (!item.workspaceName || !label || !role || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
        rest.some(m => m.email.toLowerCase() === email.toLowerCase())) {
      throw new ApiError('INVALID_STAFF','이름과 역할, 중복되지 않은 이메일을 확인하세요.',400)
    }
    if (tierId && (!tier || rest.filter(m => m.tierId === tierId).length >= tier.count)) {
      throw new ApiError('FULL','선택한 등급에 남은 좌석이 없습니다.',409)
    }
    const saved = { id:current?.id || crypto.randomUUID(), label,email,role,tierId,pending }
    if (current) Object.assign(current,saved)
    else item.team = [...team,saved]
  }
  item.version++
  return { version:item.version }
}

export function teamExample(plans:Plan[],contracts:Contract[],policy:'accept'|'send') {
  plans.push({ ...plans[0], id:'team', name:'제작팀 플랜', currency:'USD', cost:'20', mode:'member',
    workspace:true, perSeat:true, pendingSeats:policy, monthlyWon:0 })
  contracts.push({ ...contracts[1], id:'team', planId:'team', workspaceName:'제작팀', cost:'180', sharing:false,
    tiers:[{ id:'a',name:'Standard',count:5,cost:'20' },{ id:'b',name:'Premium',count:1,cost:'80' }],
    team:['서연','도윤','하늘','유진','민준','서아'].map((label,i) => ({
      id:String(i), label, email:`team${i+1}@example.invalid`, role:i ? '구성원':'관리자',
      pending:i === 4, tierId:i === 5 ? '': i ? 'a':'b',
    })) })
}
