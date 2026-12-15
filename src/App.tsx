import { useEffect } from 'react'
import AppLayout from './components/layout/AppLayout'
import { useAuth } from './context/AuthContext'
import { DataProvider, useDataReady } from './context/DataContext'
import { PomodoroProvider } from './context/PomodoroContext'
import { SettingsProvider, useSettings } from './context/SettingsContext'
import { SyncProvider } from './context/SyncContext'
import { useWidgetBridgeSync } from './hooks/useWidgetBridgeSync'
import LoginPage from './pages/LoginPage'

function AuthenticatedShell(): React.JSX.Element {
  const { user } = useAuth()
  const settings = useSettings()
  const dataReady = useDataReady()
  useWidgetBridgeSync()

  // Mantener settings.userName alineado con el nombre de la cuenta para saludos y copias
  useEffect(() => {
    if (!settings.ready || !user?.displayName) return
    if (settings.settings.userName !== user.displayName) {
      settings.update({ userName: user.displayName })
    }
  }, [settings, user?.displayName])

  if (!settings.ready || !dataReady) {
    return <div className="flex h-full items-center justify-center text-muted">Cargando…</div>
  }

  return <AppLayout />
}

function App(): React.JSX.Element {
  const { user, loading } = useAuth()

  if (loading) {
    return <div className="flex h-full items-center justify-center text-muted">Cargando…</div>
  }

  if (!user) return <LoginPage />

  return (
    <SettingsProvider key={user.id}>
      <DataProvider key={user.id}>
        <PomodoroProvider key={user.id}>
          <SyncProvider key={user.id}>
            <AuthenticatedShell />
          </SyncProvider>
        </PomodoroProvider>
      </DataProvider>
    </SettingsProvider>
  )
}

export default App
