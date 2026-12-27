import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router'
import { Home } from './pages/Home'
import { Player } from './pages/Player'
import { Host } from './pages/Host'
import { HostRoom } from './pages/HostRoom'
import { Screen } from './pages/Screen'
import { Winter } from './art/Winter'
import { configProblem } from './lib/supabase'
import '@fontsource/huninn'
import './styles.css'

// iPhone 要有觸控監聽，按鈕的「按下」效果才會出現
document.addEventListener('touchstart', () => {}, { passive: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Winter />
    {configProblem ? (
      <main className="page">
        <h1>還差一步設定</h1>
        <p className="error">{configProblem}</p>
      </main>
    ) : (
      <HashRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/r/:code" element={<Player />} />
          <Route path="/host" element={<Host />} />
          <Route path="/host/:code" element={<HostRoom />} />
          <Route path="/screen/:code" element={<Screen />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </HashRouter>
    )}
  </StrictMode>,
)
