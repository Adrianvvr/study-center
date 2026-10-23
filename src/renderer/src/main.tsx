import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { SettingsProvider } from './context/SettingsContext'
import { DataProvider } from './context/DataContext'
import { PomodoroProvider } from './context/PomodoroContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <DataProvider>
        <PomodoroProvider>
          <App />
        </PomodoroProvider>
      </DataProvider>
    </SettingsProvider>
  </StrictMode>
)
