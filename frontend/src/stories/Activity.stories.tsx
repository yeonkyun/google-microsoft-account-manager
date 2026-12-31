import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Activity', parameters:{ layout:'fullscreen' } })
export const HistoryLoading = meta.story({ name:'열람 기록 불러오는 중', render:() => <Demo path="/activity" loading /> })
export const History = meta.story({ name:'열람과 변경 기록', render:() => <Demo path="/activity" /> })
