import preview from '../../.storybook/preview'
import { SelectField } from '../shared/ui/Field'

const meta = preview.meta({
  title: 'Orbit/SelectField',
  component: SelectField,
  args: { label: '플랫폼', defaultValue: 'google', compact: false, disabled: false },
  render: args => (
    <SelectField {...args}>
      <option value="google">Google</option>
      <option value="microsoft">Microsoft</option>
      <option value="other">새 플랫폼</option>
    </SelectField>
  ),
})

export const Default = meta.story({ name: '기본' })
export const Compact = meta.story({ name: '목록 필터', args: { compact: true } })
export const Disabled = meta.story({ name: '선택 불가', args: { disabled: true } })
