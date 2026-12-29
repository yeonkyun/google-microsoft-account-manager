import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Groups', parameters:{ layout:'fullscreen' } })
export const List = meta.story({ name:'가족 그룹과 정원', render:() => <Demo path="/groups" /> })
export const Invite = meta.story({
  name:'초대 만료와 자리 유지',render:() => <Demo path="/groups/2" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'다솔 관리'}))
    await userEvent.selectOptions(canvas.getByLabelText('초대 상태'),'expired')
  },
})
export const Shared = meta.story({ name:'구독 두 개, 명단 한 개', render:() => <Demo path="/groups/2" /> })
export const Unknown = meta.story({ name:'외부 정원 미확인', render:() => <Demo path="/groups/7" /> })
