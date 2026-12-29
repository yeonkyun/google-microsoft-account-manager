import { defineMain } from '@storybook/react-vite/node'

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  storySorts: [{ order: ['Orbit', [
    'Overview', 'Dashboard', 'Accounts', 'Plans', 'Groups', 'Buyers', 'Cash', 'Activity', 'Settings',
    'Navigation', 'Session', 'Button', 'TextField', 'SelectField', 'StatusBadge', 'DataTable',
  ]] }],
  features: { sidebarOnboardingChecklist: false },
})
