import { MemoryRouter } from 'react-router'
import preview from '../../.storybook/preview'
import { Session } from '../app/Session'
import { ApiError } from '../shared/http/request'

const meta = preview.meta({ title: 'Orbit/Session', parameters: { layout: 'fullscreen' } })

function Example({ verify = false }) {
  return <MemoryRouter>
    <Session send={async path => {
      if (path === '/session') return { state: verify ? 'verify' : 'anonymous' }
      throw new ApiError('INVALID', '입력값을 확인하고 다시 시도하세요.', 400)
    }}>{null}</Session>
  </MemoryRouter>
}

export const Login = meta.story({ name: '운영자 로그인과 입력 오류', render: () => <Example /> })
export const Verify = meta.story({ name: '추가 인증', render: () => <Example verify /> })
