import { statuses, type Account } from '../../features/accounts/model'
import { StatusBadge } from './StatusBadge'

export function AccountStatus({ status }: { status: Account['accountStatus'] }) {
  const tone = { active: 'success', verification: 'warning', recovery: 'warning', unverified: 'neutral', suspended: 'danger' } as const
  return <StatusBadge tone={tone[status]}>{statuses[status]}</StatusBadge>
}
