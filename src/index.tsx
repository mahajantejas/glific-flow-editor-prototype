import './i18n/config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { getAssets } from './api'
import { loadFlow, startAutosave } from './services/FlowSync'
import { useStore } from './store/FlowStore'

if (import.meta.env.DEV) (window as any).__store = useStore

// Load the organisation's data and the starting flow before the first render.
useStore.setState({ assets: await getAssets() })
useStore.setState({ flow: await loadFlow('registration') })
startAutosave()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
