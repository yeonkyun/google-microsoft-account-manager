import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({
  title: 'Orbit/Navigation',
  parameters: { layout: 'fullscreen' },
})

export const Shortcuts = meta.story({
  name: '전체 메뉴',
  render: () => <Demo path="/menu" />,
})

export const NotFound = meta.story({
  name: '잘못된 주소에서 복귀',
  render: () => <Demo path="/unknown" />,
})
