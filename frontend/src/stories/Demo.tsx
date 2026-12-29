import { useState } from 'react'
import { App } from '../app/App'
import { Session } from '../app/Session'
import { createDemo } from '../demo/server'

export function Demo() {
  const [send] = useState(createDemo)
  return <Session demo send={send}><App /></Session>
}
