import preview from '../../.storybook/preview'
import {ForecastOrbit} from '../features/dashboard/ForecastOrbit'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Dashboard',parameters:{layout:'fullscreen'}})
export const Loading = meta.story({name:'운영 현황과 할 일 불러오는 중',render:() => <Demo loading />})
export const Default = meta.story({name:'계정과 구독 운영 현황',render:() => <Demo />})
export const Orbit = meta.story({
  name:'결제 예정 카드의 궤도',parameters:{layout:'centered'},render:() => <ForecastOrbit />,
})
export const Expiry = meta.story({
  name:'만료일별 구매자 확인',render:() => <Demo />,
  play:async ({canvas,userEvent}) => {
    await canvas.findByRole('heading',{name:'만료 예정 구매자'})
    const select = canvas.queryByRole('combobox',{name:'만료 기간'})
    if (select) await userEvent.selectOptions(select,canvas.getAllByRole('option',{name:/\(\d+건\)/})[1])
    else await userEvent.click(canvas.getAllByRole('button',{name:/^[1-9]\d*건/})[0])
  },
})
export const Empty = meta.story({name:'데이터가 없는 플랫폼',render:() => <Demo path="/?platform=microsoft" />})
export const Retry = meta.story({name:'첫 조회 실패 후 다시 시도',render:() => <Demo failure={503} />})
export const Search = meta.story({
  name:'같은 이름의 구매자와 관리 계정',render:() => <Demo />,
  play:async ({canvas,userEvent}) => {
    const box = await canvas.findByRole('searchbox',{name:'통합 검색'})
    await userEvent.type(box,'하늘{Enter}')
    await userEvent.click(await canvas.findByRole('button',{name:/하늘.*이서진.*요약/}))
  },
})
