import { useState } from 'react'
import preview from '../../.storybook/preview'
import { TextField } from '../shared/ui/Field'

const meta = preview.meta({
  title: 'Orbit/TextField',
  component: TextField,
  args: { label: '계정 이메일', type: 'email', placeholder: 'account@example.invalid', required: true },
})

export const Empty = meta.story({ name: '기본' })
export const Invalid = meta.story({
  name: '오류',
  args: { defaultValue: 'orbit@', error: '이메일 형식을 확인하세요.' },
})
export const ReadOnly = meta.story({
  name: '읽기 전용',
  args: { defaultValue: 'account-001-long-address@example.invalid', readOnly: true },
})
export const Search = meta.story({
  name: '목록 검색',
  args: { label: '구매자 검색', type: 'search', placeholder: '닉네임 또는 이메일 검색', compact: true, required: false },
})

export const OptionalDate = meta.story({
  name: '날짜 선택과 지우기',
  args: { label: '종료일', type: 'date', required: false },
  render: function DateInput(args) {
    const [value,setValue] = useState('')
    return <TextField {...args} value={value} onChange={event => setValue(event.target.value)} />
  },
})

export const BoundedDate = meta.story({
  name: '기간 제한과 윤일',
  args: { label: '입금일', type: 'date', name: 'date', defaultValue: '2028-02-29', min: '2028-02-15', max: '2028-03-10' },
  render: args => <form><TextField {...args} /></form>,
})

export const YearAndMonth = meta.story({
  name: '연도와 월 바로 선택',
  args: { label: '구독 시작일', type: 'date', defaultValue: '2028-02-29' },
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'구독 시작일 달력 열기'}))
    await userEvent.click(await canvas.findByRole('button',{name:/연도 선택/}))
  },
})
