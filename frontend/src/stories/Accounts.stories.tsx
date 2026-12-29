import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title: 'Orbit/Accounts', parameters: { layout: 'fullscreen' } })
export const List = meta.story({ name: '전체 계정과 프로필 필터', render: () => <Demo path="/accounts" /> })
export const Empty = meta.story({ name: '계정이 없는 플랫폼', render: () => <Demo path="/accounts?platform=microsoft" /> })
