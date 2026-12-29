import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { App } from '../app/App'
import { Session } from '../app/Session'
import { createDemo } from '../demo/server'

export function Demo({ path = '/', team }: { path?: string; team?:'send'|'accept' }) {
  const [send] = useState(() => createDemo(team))
  return <MemoryRouter initialEntries={[path]}><Session demo send={send}><App /></Session></MemoryRouter>
}
