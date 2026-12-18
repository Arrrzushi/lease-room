import '@fontsource-variable/anek-latin/wdth.css'
import '@fontsource-variable/anek-devanagari/wght.css'
import '@fontsource-variable/literata/wght.css'
import './styles/base.css'
import './styles/page.css'
import './styles/plan.css'
import './styles/room.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
