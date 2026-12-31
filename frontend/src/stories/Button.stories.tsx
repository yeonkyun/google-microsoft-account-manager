import preview from '../../.storybook/preview'
import { Button } from '../shared/ui/Button'
import styles from './Button.module.css'

const sizes = [
  ['small', '작게'],
  ['medium', '기본'],
  ['large', '크게'],
] as const

const meta = preview.meta({
  title: 'Orbit/Button',
  component: Button,
  args: { children: '저장', variant: 'primary', size: 'medium', loading: false, disabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'soft', 'danger'] },
    size: { control: 'inline-radio', options: sizes.map(([size]) => size) },
    children: { control: 'text' },
  },
})

export const Sizes = meta.story({
  name: '크기 비교',
  args: { children: '구매자 등록' },
  parameters: { controls: { exclude: ['size'] } },
  render: args => (
    <dl className={styles.sizes}>
      {sizes.map(([size, label]) => (
        <div key={size}>
          <dt>{label} <code>{size}</code></dt>
          <dd><Button {...args} size={size} /></dd>
        </div>
      ))}
    </dl>
  ),
})

export const Primary = meta.story({ name: '기본' })
export const Secondary = meta.story({ name: '보조', args: { variant: 'secondary', children: '취소' } })
export const Soft = meta.story({ name: '연한 강조', args: { variant: 'soft', children: '상세 보기' } })
export const Danger = meta.story({ name: '위험', args: { variant: 'danger', children: '영구 삭제' } })
export const Busy = meta.story({ name: '처리 중', args: { loading: true, children: '저장 중' } })
export const Disabled = meta.story({ name: '비활성', args: { disabled: true } })
