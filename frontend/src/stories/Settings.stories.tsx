import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title: 'Orbit/Settings', parameters: { layout: 'fullscreen' } })
export const Platforms = meta.story({ name: '플랫폼 추가와 수정', render: () => <Demo path="/settings/platforms" /> })
