import './i18n/config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { getAssets, getSampleContacts } from './api'
import { loadFlow, startAutosave } from './services/FlowSync'
import { useStore } from './store/FlowStore'

if (import.meta.env.DEV) (window as any).__store = useStore

// Load the organisation's data and the starting flow before the first render.
const [assets, sampleContacts] = await Promise.all([getAssets(), getSampleContacts()])
useStore.setState({ assets, sampleContacts, previewContactId: sampleContacts[0]?.id ?? null })
useStore.setState({ flow: await loadFlow('registration') })
startAutosave()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
