import preview from '../../.storybook/preview'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Cash',parameters:{layout:'fullscreen'}})
export const Overview = meta.story({name:'실제 입출금과 결제 예정',render:() => <Demo path="/cash" />})
export const Estimate = meta.story({
  name:'고시 단위와 기준일',render:() => <Demo path="/cash" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'JPY 환율 입력'}))
  },
})
