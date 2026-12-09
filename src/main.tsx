import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { prefetchAll } from './lib/questionService'
import { scheduleIdle } from './lib/chunkError'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

scheduleIdle(prefetchAll)
