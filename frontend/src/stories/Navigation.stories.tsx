import { MemoryRouter } from 'react-router'
import preview from '../../.storybook/preview'
import { App } from '../app/App'

const meta = preview.meta({
  title: 'Orbit/Navigation',
  parameters: { layout: 'fullscreen' },
})

export const Shortcuts = meta.story({
  name: '전체 메뉴',
  render: () => <MemoryRouter initialEntries={['/menu']}><App /></MemoryRouter>,
})

export const NotFound = meta.story({
  name: '잘못된 주소에서 복귀',
  render: () => <MemoryRouter initialEntries={['/unknown']}><App /></MemoryRouter>,
})
