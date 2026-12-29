import preview from '../../.storybook/preview'
import { StatusBadge } from '../shared/ui/StatusBadge'

const meta = preview.meta({
  title: 'Orbit/StatusBadge',
  component: StatusBadge,
  argTypes: { tone: { control: 'radio', options: ['success', 'warning', 'danger', 'info', 'selected', 'neutral'] } },
})

export const Account = meta.story({ name: '계정 상태', args: { tone: 'success', children: '정상' } })
export const Invitation = meta.story({ name: '초대 상태', args: { tone: 'warning', children: '수락 대기' } })
