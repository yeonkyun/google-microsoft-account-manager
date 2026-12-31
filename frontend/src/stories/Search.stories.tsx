import preview from '../../.storybook/preview'
import {Demo} from './Demo'

const meta = preview.meta({title:'Orbit/Search',parameters:{layout:'fullscreen'}})

export const Suggestions = meta.story({
  name:'통합 검색 추천어 선택',render:() => <Demo />,
  play:async ({canvas,userEvent}) => {
    const field = await canvas.findByRole('searchbox',{name:'통합 검색'})
    await userEvent.type(field,'orbit.')
    await canvas.findByRole('listbox',{name:'추천 검색어'})
    await userEvent.keyboard('{ArrowDown}')
  },
})
