import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title: 'Orbit/Settings', parameters: { layout: 'fullscreen' } })
export const Platforms = meta.story({ name: '플랫폼 추가와 수정', render: () => <Demo path="/settings/platforms" /> })
export const PlatformIcon = meta.story({
  name:'플랫폼 아이콘 끌어 놓기', render:() => <Demo path="/settings/platforms" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'Google 수정'}))
    canvas.getByRole('button',{name:'아이콘 선택'}).focus()
  },
})
export const Renewal = meta.story({ name:'연장 안내문 편집과 미리보기', render:() => <Demo path="/settings/renewal-message" /> })
export const Channels = meta.story({ name:'연락 채널 목록', render:() => <Demo path="/settings/channels" /> })
export const Channel = meta.story({
  name:'오픈채팅 입력 항목 수정', render:() => <Demo path="/settings/channels" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'카카오톡 오픈채팅 수정'}))
  },
})
