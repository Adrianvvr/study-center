import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import ErrorBoundary from './components/ui/ErrorBoundary'
import { SettingsProvider } from './context/SettingsContext'
import { DataProvider } from './context/DataContext'
import { PomodoroProvider } from './context/PomodoroContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <DataProvider>
        <PomodoroProvider>
          {/* Reduce animaciones si el sistema lo pide (accesibilidad) */}
          <MotionConfig reducedMotion="user">
            <ErrorBoundary label="la aplicación">
              <App />
            </ErrorBoundary>
          </MotionConfig>
        </PomodoroProvider>
      </DataProvider>
    </SettingsProvider>
  </StrictMode>
)
