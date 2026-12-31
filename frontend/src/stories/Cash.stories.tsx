import preview from '../../.storybook/preview'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Cash',parameters:{layout:'fullscreen'}})
export const Loading = meta.story({name:'거래와 결제 예정 불러오는 중',render:() => <Demo path="/cash" loading />})
export const Overview = meta.story({name:'실제 입출금과 결제 예정',render:() => <Demo path="/cash" />})
export const Estimate = meta.story({
  name:'고시 단위와 기준일',render:() => <Demo path="/cash" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'JPY 환율 입력'}))
  },
})
