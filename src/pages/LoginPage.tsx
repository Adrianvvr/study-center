import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import logoUrl from '../assets/logo.png'
import { useSettings } from '../context/SettingsContext'

/** Login sin contraseña: solo pide el nombre y lo recuerda. */
export default function LoginPage(): React.JSX.Element {
  const { update } = useSettings()
  const [name, setName] = useState('')

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = name.trim()
    if (clean) update({ userName: clean })
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35 }}
        className="glass w-full max-w-sm space-y-5 p-8 text-center"
      >
        <img
          src={logoUrl}
          alt="Study Center"
          className="mx-auto h-16 w-16 rounded-2xl object-cover shadow-md"
        />
        <div>
          <h1 className="text-2xl font-semibold">¡Bienvenido/a!</h1>
          <p className="mt-1 text-sm text-muted">¿Cómo te llamas? Solo lo guardo para saludarte.</p>
        </div>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          placeholder="Tu nombre"
          aria-label="Tu nombre"
          autoComplete="given-name"
          className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-center outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 font-medium text-bg transition hover:scale-[1.02] disabled:opacity-40"
        >
          Entrar <ArrowRight size={18} />
        </button>
      </motion.form>
    </div>
  )
}
