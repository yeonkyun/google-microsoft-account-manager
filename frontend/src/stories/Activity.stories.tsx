import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Activity', parameters:{ layout:'fullscreen' } })
export const History = meta.story({ name:'열람과 변경 기록', render:() => <Demo path="/activity" /> })
