import preview from '../../.storybook/preview'
import { Button } from '../shared/ui/Button'

const meta = preview.meta({
  title: 'Orbit/Button',
  component: Button,
  args: { children: '저장', variant: 'primary', loading: false, disabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'soft', 'danger'] },
    children: { control: 'text' },
  },
})

export const Primary = meta.story({ name: '기본' })
export const Secondary = meta.story({ name: '보조', args: { variant: 'secondary', children: '취소' } })
export const Soft = meta.story({ name: '연한 강조', args: { variant: 'soft', children: '상세 보기' } })
export const Danger = meta.story({ name: '위험', args: { variant: 'danger', children: '영구 삭제' } })
export const Busy = meta.story({ name: '처리 중', args: { loading: true, children: '저장 중' } })
export const Disabled = meta.story({ name: '비활성', args: { disabled: true } })
