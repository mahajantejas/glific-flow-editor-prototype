import './i18n/config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { getAssets, getSampleFlow } from './api'
import { useStore } from './store/FlowStore'

if (import.meta.env.DEV) (window as any).__store = useStore

// Load the organisation's data and the starting flow before the first render.
const [assets, flow] = await Promise.all([getAssets(), getSampleFlow('registration')])
useStore.setState({ assets, flow })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
