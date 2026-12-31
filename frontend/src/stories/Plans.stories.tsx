import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Plans', parameters:{ layout:'fullscreen' } })
export const Staff = meta.story({ name:'발송할 때 좌석 차감', render:() => <Demo path="/subscriptions/team" team="send" /> })
export const OnAccept = meta.story({ name:'수락할 때 좌석 차감', render:() => <Demo path="/subscriptions/team" team="accept" /> })
export const AccountSearch = meta.story({ name:'관리 계정 검색과 선택', render:() => <Demo path="/subscriptions/new" /> })
export const AddSubscription = meta.story({ name:'계정에서 구독 추가', render:() => <Demo path="/subscriptions/new?account=25" /> })
export const SchedulesLoading = meta.story({name:'구독 일정 불러오는 중',render:() => <Demo path="/subscriptions/1" loading />})
export const EditorLoading = meta.story({name:'계정과 결제 일정 불러오는 중',render:() => <Demo path="/subscriptions/1/edit" loading />})
export const EditSubscription = meta.story({ name:'학생 혜택과 유지 계획', render:() => <Demo path="/subscriptions/1/edit" /> })
export const Subscriptions = meta.story({ name:'계정별 구독 일정', render:() => <Demo path="/subscriptions" /> })
export const Files = meta.story({
  name:'증빙 파일 첨부',
  render:() => <Demo path="/subscriptions/1" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'파일 업로드'}))
  },
})
export const Benefit = meta.story({ name:'혜택 기한과 결제 일정', render:() => <Demo path="/subscriptions/1" /> })
export const Expense = meta.story({
  name:'외화 결제의 원화 청구액 확정', render:() => <Demo path="/subscriptions/4" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'카드 청구액 입력'}))
  },
})
export const Recorded = meta.story({
  name:'같은 결제 회차 중복 방지',render:() => <Demo path="/subscriptions/3" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'구독비 기록'}))
    await canvas.findByText(/이미 기록한 회차/)
  },
})
export const RemindersLoading = meta.story({ name:'알림 설정 불러오는 중', render:() => <Demo path="/settings/reminders" loading /> })
export const Reminders = meta.story({ name:'구독 일정과 만료 알림', render:() => <Demo path="/settings/reminders" /> })
export const CatalogLoading = meta.story({ name:'요금제 목록 불러오는 중', render:() => <Demo path="/plans" loading /> })
export const Catalog = meta.story({ name:'통화별 요금제', render:() => <Demo path="/plans" /> })
export const Editor = meta.story({ name:'요금제 수정', render:() => <Demo path="/plans/1/edit" /> })
export const Workspace = meta.story({
  name:'구성원별 워크스페이스',
  render:() => <Demo path="/plans/new" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.selectOptions(await canvas.findByLabelText('공유 방식'),'member')
    await userEvent.selectOptions(canvas.getByLabelText('그룹 유형'),'workspace')
    await userEvent.selectOptions(canvas.getByLabelText('공급사 과금 기준'),'seat')
  },
})
