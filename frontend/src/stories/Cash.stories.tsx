import preview from '../../.storybook/preview'
import {day,shiftDay} from '../shared/dates'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Cash',parameters:{layout:'fullscreen'}})
export const Loading = meta.story({name:'거래와 결제 예정 불러오는 중',render:() => <Demo path="/cash" loading />})
export const Overview = meta.story({name:'실제 입출금과 결제 예정',render:() => <Demo path="/cash" />})
export const Schedule = meta.story({
  name:'긴 결제 예정 목록',render:() => <Demo path="/cash" />,
  play:async ({canvas,userEvent}) => {
    // 월말에도 체험 계정의 결제일이 충분히 모인 달을 연다.
    await userEvent.selectOptions(await canvas.findByRole('combobox',{name:'정산 월'}),shiftDay(day(),10).slice(0,7))
    const more=await canvas.findByRole('button',{name:'아래 더 보기'})
    more.closest('section')?.scrollIntoView({block:'center'})
  },
})
export const Trend = meta.story({
  name:'연간 입금 추이', render:() => <Demo path="/cash" />,
  play:async ({canvas,userEvent}) => {
    await canvas.findByRole('combobox',{name:'그래프 항목'})
    await userEvent.click(canvas.getByRole('button',{name:'년'}))
  },
})
export const Estimate = meta.story({
  name:'고시 단위와 기준일',render:() => <Demo path="/cash" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'JPY 환율 입력'}))
  },
})
