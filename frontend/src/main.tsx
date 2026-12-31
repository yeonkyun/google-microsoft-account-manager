import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './app/App'
import { Session } from './app/Session'
import { send } from './shared/http/request'
import './shared/styles/tokens.css'

async function start() {
  const root = document.getElementById('root')
  const demo = import.meta.env.DEV && import.meta.env.VITE_MODE !== 'server'
  const transport = demo ? (await import('./demo/server')).createDemo() : send
  if (root) createRoot(root).render(
    <BrowserRouter>
      <Session send={transport} demo={demo}><App /></Session>
    </BrowserRouter>
  )
}

void start()
