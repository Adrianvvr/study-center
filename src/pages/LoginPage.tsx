import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  Mail,
  User
} from 'lucide-react'
import logoUrl from '../assets/logo.png'
import { useAuth } from '../context/AuthContext'

type AuthTab = 'login' | 'register' | 'reset'

export default function LoginPage(): React.JSX.Element {
  const { signIn, signUp, requestPasswordReset, isCloudConfigured } = useAuth()
  const [tab, setTab] = useState<AuthTab>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const switchTab = (next: AuthTab): void => {
    setTab(next)
    setError(null)
    setNotice(null)
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    setBusy(true)

    try {
      if (tab === 'login') {
        const res = await signIn({ email, password })
        if (res.error) setError(res.error)
      } else if (tab === 'register') {
        const res = await signUp({ displayName: name, email, password })
        if (res.error) {
          setError(res.error)
        } else if (res.needsEmailConfirmation) {
          setNotice(
            'Cuenta creada. Revisa tu correo electrónico para confirmarla y luego inicia sesión.'
          )
          setTab('login')
          setPassword('')
        }
      } else {
        const res = await requestPasswordReset(email)
        if (res.ok) {
          setNotice('Te hemos enviado un correo con instrucciones para restablecer tu contraseña.')
        } else if (res.error) {
          setError(res.error)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-6">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="glass w-full max-w-md space-y-5 p-7 sm:p-8"
      >
        <div className="text-center">
          <img
            src={logoUrl}
            alt="Study Center"
            className="mx-auto h-14 w-14 rounded-2xl object-cover shadow-md"
          />
          <h1 className="mt-3 text-2xl font-semibold">
            {tab === 'login'
              ? 'Bienvenido/a de nuevo'
              : tab === 'register'
                ? 'Crea tu cuenta'
                : 'Recuperar contraseña'}
          </h1>
          <p className="mt-1 text-xs text-muted">
            {tab === 'reset'
              ? 'Introduce tu correo para recibir un enlace de recuperación.'
              : 'Tus asignaturas, apuntes, agenda y progreso sincronizados en todos tus dispositivos.'}
          </p>
        </div>

        {tab !== 'reset' ? (
          <div
            role="tablist"
            aria-label="Modo de acceso"
            className="grid grid-cols-2 gap-1 rounded-xl border border-line/80 bg-surface-strong/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => switchTab('login')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'login' ? 'bg-accent text-bg shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              onClick={() => switchTab('register')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'register' ? 'bg-accent text-bg shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Crear cuenta
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => switchTab('login')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-strong hover:underline"
          >
            <ArrowLeft size={14} /> Volver a iniciar sesión
          </button>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {tab === 'register' && (
            <div className="space-y-1">
              <label htmlFor="auth-name" className="block text-xs font-medium text-muted">
                Nombre (para saludarte)
              </label>
              <div className="relative">
                <User
                  size={15}
                  className="pointer-events-none absolute top-3 left-3.5 text-muted"
                />
                <input
                  id="auth-name"
                  autoFocus
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={35}
                  placeholder="Tu nombre"
                  autoComplete="name"
                  className="w-full rounded-xl border border-line bg-surface-strong py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-accent"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="auth-email" className="block text-xs font-medium text-muted">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute top-3 left-3.5 text-muted" />
              <input
                id="auth-email"
                type="email"
                autoFocus={tab !== 'register'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                autoComplete="email"
                className="w-full rounded-xl border border-line bg-surface-strong py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>

          {tab !== 'reset' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="block text-xs font-medium text-muted">
                  Contraseña
                </label>
                {tab === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchTab('reset')}
                    className="text-[11px] font-medium text-accent-strong hover:underline"
                  >
                    ¿La olvidaste?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock
                  size={15}
                  className="pointer-events-none absolute top-3 left-3.5 text-muted"
                />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === 'register' ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
                  autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl border border-line bg-surface-strong py-2.5 pr-10 pl-10 text-sm outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute top-2.5 right-3 rounded p-0.5 text-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-400"
            >
              {error}
            </p>
          )}

          {notice && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300"
            >
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <span>{notice}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-bg transition hover:opacity-95 disabled:opacity-50"
          >
            <span>
              {busy
                ? 'Procesando…'
                : tab === 'login'
                  ? 'Entrar'
                  : tab === 'register'
                    ? 'Crear cuenta'
                    : 'Enviar instrucciones'}
            </span>
            {!busy && <ArrowRight size={16} />}
          </button>
        </form>

        <div className="flex items-center justify-center gap-2 border-t border-line/50 pt-3 text-[11px] text-muted">
          {isCloudConfigured ? (
            <>
              <Cloud size={13} className="text-accent-strong" />
              <span>Conectado a Supabase · Sincronización en la nube activa</span>
            </>
          ) : (
            <>
              <HardDrive size={13} className="text-accent-strong" />
              <span>Modo local de prueba · Listo para conectar Supabase en .env</span>
            </>
          )}
        </div>
      </motion.div>
    </div>
  )
}
