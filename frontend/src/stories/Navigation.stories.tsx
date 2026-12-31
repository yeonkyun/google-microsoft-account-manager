import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({
  title: 'Orbit/Navigation',
  parameters: { layout: 'fullscreen' },
})

export const Breadcrumbs = meta.story({
  name:'계정 수정 경로 펼치기',
  render: () => <Demo path="/accounts/1/edit" />,
})

export const Shortcuts = meta.story({
  name: '전체 메뉴',
  render: () => <Demo path="/menu" />,
})

export const Guide = meta.story({
  name:'처음 등록부터 정산까지 이용 안내',
  render:() => <Demo path="/guide" />,
})

export const NotFound = meta.story({
  name: '잘못된 주소에서 복귀',
  render: () => <Demo path="/unknown" />,
})

export const UnknownPlatform = meta.story({
  name:'등록되지 않은 플랫폼에서 복귀',
  render:() => <Demo path="/accounts?platform=missing" />,
})
