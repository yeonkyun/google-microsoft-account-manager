import preview from '../../.storybook/preview'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Dashboard',parameters:{layout:'fullscreen'}})
export const Default = meta.story({name:'계정과 구독 운영 현황',render:() => <Demo />})
export const Empty = meta.story({name:'데이터가 없는 플랫폼',render:() => <Demo path="/?platform=microsoft" />})
