import { defineMain } from '@storybook/react-vite/node'

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  storySorts: [{ order: ['Orbit', ['Overview', 'Button', 'TextField', 'SelectField', 'StatusBadge', 'DataTable']] }],
  features: { sidebarOnboardingChecklist: false },
})
