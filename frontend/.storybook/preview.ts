import { definePreview } from '@storybook/react-vite'
import '../src/shared/styles/tokens.css'

export default definePreview({
  addons: [],
  parameters: {
    layout: 'centered',
    viewport: {
      options: {
        pc: { name: 'PC 1920 × 945', type: 'desktop', styles: { width: '1920px', height: '945px' } },
        laptop: { name: '노트북 1280 × 800', type: 'desktop', styles: { width: '1280px', height: '800px' } },
        tablet: { name: '태블릿 820 × 1180', type: 'tablet', styles: { width: '820px', height: '1180px' } },
        phone: { name: '아이폰 390 × 844', type: 'mobile', styles: { width: '390px', height: '844px' } },
        small: { name: '소형 화면 320 × 720', type: 'mobile', styles: { width: '320px', height: '720px' } },
      },
    },
  },
})
