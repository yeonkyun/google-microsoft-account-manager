import {useState} from 'react'
import preview from '../../.storybook/preview'
import {won} from '../shared/money'
import {Metric,MetricGroup} from '../shared/ui/MetricGroup'

const meta = preview.meta({title:'Orbit/MetricGroup',parameters:{layout:'padded'}})
const counts = ['전체 그룹','신규 배정 후보','초대 수락 대기','가입 확인 필요']

function Counts({loading=false}) {
  return <MetricGroup label="가족 그룹 요약" loading={loading}>
    {counts.map((label,i) => <div key={label}>
      <Metric label={label} value={[104,21,3,0][i]} unit={['개','석','명','명'][i]} loading={loading} />
    </div>)}
  </MetricGroup>
}

function Amounts() {
  const [active,set] = useState(0)
  return <MetricGroup label="금액별 필터">
    {[12345678,3200,0,-14240].map((amount,i) =>
      <button key={amount} type="button" aria-pressed={active===i} onClick={() => set(i)}>
        <Metric label={['입금','환불','구독비','차액'][i]} value={won(amount)} hint={active===i ? '선택됨':'선택 가능'} />
      </button>)}
  </MetricGroup>
}

export const Default = meta.story({name:'읽기 전용 집계',render:() => <Counts />})
export const Loading = meta.story({name:'불러오는 중',render:() => <Counts loading />})
export const Selectable = meta.story({name:'필터와 긴 금액',render:() => <Amounts />})
