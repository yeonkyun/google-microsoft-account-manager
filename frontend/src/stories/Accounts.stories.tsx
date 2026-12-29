import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title: 'Orbit/Accounts', parameters: { layout: 'fullscreen' } })
export const List = meta.story({ name: '전체 계정과 프로필 필터', render: () => <Demo path="/accounts" /> })
export const Empty = meta.story({ name: '계정이 없는 플랫폼', render: () => <Demo path="/accounts?platform=microsoft" /> })
export const Create = meta.story({ name: '계정 등록', render: () => <Demo path="/accounts/new" /> })
export const Detail = meta.story({ name: '프로필이 두 개인 계정', render: () => <Demo path="/accounts/1" /> })
export const Edit = meta.story({ name: '추가 확인이 필요한 계정 수정', render: () => <Demo path="/accounts/3/edit" /> })
