import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import ErrorBoundary from './components/ui/ErrorBoundary'
import { ConfirmProvider } from './components/ui/ConfirmProvider'
import { AuthProvider } from './context/AuthContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      {/* Reduce animaciones si el sistema lo pide (accesibilidad) */}
      <MotionConfig reducedMotion="user">
        <ConfirmProvider>
          <ErrorBoundary label="la aplicación">
            <App />
          </ErrorBoundary>
        </ConfirmProvider>
      </MotionConfig>
    </AuthProvider>
  </StrictMode>
)
