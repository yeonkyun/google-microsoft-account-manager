import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Activity', parameters:{ layout:'fullscreen' } })
export const HistoryLoading = meta.story({ name:'열람 기록 불러오는 중', render:() => <Demo path="/activity" loading /> })
export const History = meta.story({ name:'열람과 변경 기록', render:() => <Demo path="/activity" /> })
export const ReversedDates = meta.story({
  name:'종료일이 시작일보다 빠른 경우', render:() => <Demo path="/activity" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.type(await canvas.findByLabelText('시작일'),'2026-12-30')
    await userEvent.type(canvas.getByLabelText('종료일'),'2026-12-15')
    await userEvent.tab()
  },
})
