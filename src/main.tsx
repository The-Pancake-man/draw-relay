import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router'
import { Home } from './pages/Home'
import { Player } from './pages/Player'
import { Host } from './pages/Host'
import { Screen } from './pages/Screen'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/r/:code" element={<Player />} />
        <Route path="/host" element={<Host />} />
        <Route path="/screen/:code" element={<Screen />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
