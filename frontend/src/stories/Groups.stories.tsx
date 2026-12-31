import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Groups', parameters:{ layout:'fullscreen' } })
export const MembersLoading = meta.story({name:'그룹 명단 불러오는 중',render:() => <Demo path="/groups/1" loading />})
export const List = meta.story({ name:'가족 그룹과 정원', render:() => <Demo path="/groups" /> })
export const PerPlan = meta.story({
  name:'상품별 배정 제외 사유',render:() => <Demo path="/groups" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.selectOptions(await canvas.findByRole('combobox',{name:'요금제'}),'1')
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'배정 상태'}),'blocked')
    await canvas.findByText('제공 조건 확인')
  },
})
export const AddressCheck = meta.story({
  name:'초대 주소 변경과 기존 구매자 대조',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'초대 관리'}))
    const input = canvas.getByRole('textbox',{name:'초대 이메일'})
    await userEvent.clear(input)
    await userEvent.type(input,'member.4@example.invalid')
    await canvas.findByRole('checkbox',{name:/다른 구매자/})
  },
})
export const Invite = meta.story({
  name:'초대 만료와 자리 유지',render:() => <Demo path="/groups/2" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'다솔 관리'}))
    await userEvent.selectOptions(canvas.getByLabelText('초대 상태'),'expired')
  },
})
export const Shared = meta.story({ name:'구독 두 개, 명단 한 개', render:() => <Demo path="/groups/2" /> })
export const InUse = meta.story({
  name:'이용 중인 구독의 연결 해제 방지',render:() => <Demo path="/groups/2" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'그룹 수정'}))
    await userEvent.click(await canvas.findByRole('checkbox',{name:/YouTube Premium/}))
    await userEvent.click(canvas.getByRole('button',{name:'변경 저장'}))
    await canvas.findByText(/남은 이용 기간이 있는 구독/)
  },
})
export const Unknown = meta.story({ name:'외부 정원 미확인', render:() => <Demo path="/groups/7" /> })
