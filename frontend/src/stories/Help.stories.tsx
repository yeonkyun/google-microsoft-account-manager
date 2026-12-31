import preview from '../../.storybook/preview'
import { HelpHeading } from '../shared/ui/Help'
import s from '../shared/ui/Page.module.css'

const meta = preview.meta({title:'Orbit/Help'})

export const Default = meta.story({
  name:'도움말',
  render:() => <section className={s.panel}>
    <HelpHeading title="상품별 배정 후보">같은 자리가 여러 상품에 포함될 수 있습니다.</HelpHeading>
  </section>,
})
