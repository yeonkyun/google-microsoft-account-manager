import { MemoryRouter } from 'react-router'
import preview from '../../.storybook/preview'
import { Session } from '../app/Session'
import { ApiError } from '../shared/http/request'
import { Demo } from './Demo'
import sample from './setup-preview.png?inline'

const meta = preview.meta({ title: 'Orbit/Session', parameters: { layout: 'fullscreen' } })

function Example({ verify = false, setup = false }) {
  return <MemoryRouter>
    <Session send={async path => {
      if (path === '/session/logout') return
      if (path === '/session') return {
        state: verify || setup ? 'verify' : 'anonymous',
        setup: setup ? { key: 'ORBIT-PREVIEW-ONLY', qrPng: sample.split(',')[1] } : undefined,
      }
      throw new ApiError('INVALID', '입력값을 확인하고 다시 시도하세요.', 400)
    }}>{null}</Session>
  </MemoryRouter>
}

export const LoginLoading = meta.story({name:'접속 상태 확인',render:() => <Demo loading="session" />})
export const PlatformLoading = meta.story({name:'플랫폼 확인',render:() => <Demo loading="platforms" />})
export const Login = meta.story({ name: '운영자 로그인과 입력 오류', render: () => <Example /> })
export const Setup = meta.story({ name: '첫 인증 앱 연결 · 예시 QR', render: () => <Example setup /> })
export const Verify = meta.story({ name: '추가 인증', render: () => <Example verify /> })
export const Expired = meta.story({ name:'세션 만료와 다시 로그인', render:() => <Demo failure={401} /> })
export const Denied = meta.story({ name:'접근 거부와 권한 재확인', render:() => <Demo failure={403} /> })
