import './i18n/config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { getAssets, getLiveKeywords, getSampleContacts } from './api'
import { loadFlow, startAutosave } from './services/FlowSync'
import { restore, startPersisting } from './services/Persist'
import { useStore } from './store/FlowStore'

if (import.meta.env.DEV) (window as any).__store = useStore

// Load the organisation's data and the starting flow before the first render.
const [assets, sampleContacts, liveKeywords] = await Promise.all([getAssets(), getSampleContacts(), getLiveKeywords()])
useStore.setState({ assets, sampleContacts, liveKeywords, previewContactId: sampleContacts[0]?.id ?? null })
// A reload brings back the draft, its undo history and where the flow was on its way to live. A first visit opens the Enrolment sample.
if (!restore()) useStore.setState({ flow: await loadFlow('enrolment'), side: 'readiness' })
startAutosave()
startPersisting()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
