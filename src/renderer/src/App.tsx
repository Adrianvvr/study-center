import AppLayout from './components/layout/AppLayout'
import { useSettings } from './context/SettingsContext'
import { useData } from './context/DataContext'
import LoginPage from './pages/LoginPage'

function App(): React.JSX.Element {
  const settings = useSettings()
  const data = useData()

  if (!settings.ready || !data.ready) {
    return <div className="flex h-full items-center justify-center text-muted">Cargando…</div>
  }
  if (!settings.settings.userName?.trim()) return <LoginPage />
  return <AppLayout />
}

export default App
