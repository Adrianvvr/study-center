import type { AuthUser } from '../shared/types'
import { isSupabaseConfigured, supabase } from './supabase'

export interface SignInResult {
  user: AuthUser | null
  needsEmailConfirmation?: boolean
  error?: string
}

export interface SignUpInput {
  displayName: string
  email: string
  password: string
}

export interface SignInInput {
  email: string
  password: string
}

const LOCAL_USERS_KEY = 'study-center:local-auth:users'
const LOCAL_SESSION_KEY = 'study-center:local-auth:session'

interface LocalAccountRecord {
  id: string
  email: string
  displayName: string
  salt: string
  passwordHash: string
  createdAt: string
}

const normEmail = (email: string): string => email.trim().toLowerCase()

function translateAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.'
  if (m.includes('email not confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de iniciar sesión.'
  }
  if (m.includes('user already registered') || m.includes('already been registered')) {
    return 'Ya existe una cuenta registrada con ese correo.'
  }
  if (m.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.'
  }
  if (m.includes('unable to validate email address') || m.includes('invalid email')) {
    return 'El formato del correo electrónico no es válido.'
  }
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Demasiados intentos seguidos. Espera un momento e inténtalo de nuevo.'
  }
  if (m.includes('network') || m.includes('fetch')) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión a internet.'
  }
  return message || 'No se pudo completar la operación.'
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function readLocalUsers(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as LocalAccountRecord[]) : []
  } catch {
    return []
  }
}

function writeLocalUsers(users: LocalAccountRecord[]): void {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users))
}

function toLocalAuthUser(rec: LocalAccountRecord): AuthUser {
  return {
    id: rec.id,
    email: rec.email,
    displayName: rec.displayName,
    mode: 'local-preview'
  }
}

function mapSupabaseUser(u: {
  id: string
  email?: string
  user_metadata?: Record<string, unknown>
}): AuthUser {
  const metaName =
    typeof u.user_metadata?.display_name === 'string' ? u.user_metadata.display_name.trim() : ''
  const email = u.email ?? ''
  return {
    id: u.id,
    email,
    displayName: metaName || email.split('@')[0] || 'Estudiante',
    mode: 'cloud'
  }
}

export async function getCurrentSessionUser(): Promise<AuthUser | null> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session?.user) return null
    const user = mapSupabaseUser(data.session.user)
    // Intentar leer el display_name actualizado desde profiles si existe
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle()
    if (profile && typeof profile.display_name === 'string' && profile.display_name.trim()) {
      user.displayName = profile.display_name.trim()
    }
    return user
  }

  try {
    const sessionId = localStorage.getItem(LOCAL_SESSION_KEY)
    if (!sessionId) return null
    const match = readLocalUsers().find((u) => u.id === sessionId)
    return match ? toLocalAuthUser(match) : null
  } catch {
    return null
  }
}

export async function signUpAccount({
  displayName,
  email,
  password
}: SignUpInput): Promise<SignInResult> {
  const cleanName = displayName.trim()
  const cleanEmail = normEmail(email)
  if (!cleanName) return { user: null, error: 'Escribe tu nombre.' }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { user: null, error: 'Introduce un correo electrónico válido.' }
  }
  if (password.length < 6) {
    return { user: null, error: 'La contraseña debe tener al menos 6 caracteres.' }
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: { data: { display_name: cleanName } }
    })
    if (error) return { user: null, error: translateAuthError(error.message) }
    if (!data.user) return { user: null, error: 'No se pudo crear la cuenta.' }
    if (!data.session) {
      return { user: null, needsEmailConfirmation: true }
    }
    return { user: mapSupabaseUser(data.user) }
  }

  // Modo prueba local (sin .env configurado aún)
  const users = readLocalUsers()
  if (users.some((u) => u.email === cleanEmail)) {
    return { user: null, error: 'Ya existe una cuenta registrada con ese correo.' }
  }
  const salt = crypto.randomUUID()
  const passwordHash = await hashPassword(password, salt)
  const created: LocalAccountRecord = {
    id: `local-${crypto.randomUUID()}`,
    email: cleanEmail,
    displayName: cleanName,
    salt,
    passwordHash,
    createdAt: new Date().toISOString()
  }
  writeLocalUsers([...users, created])
  localStorage.setItem(LOCAL_SESSION_KEY, created.id)
  return { user: toLocalAuthUser(created) }
}

export async function signInAccount({ email, password }: SignInInput): Promise<SignInResult> {
  const cleanEmail = normEmail(email)
  if (!cleanEmail || !password) {
    return { user: null, error: 'Introduce tu correo y contraseña.' }
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password
    })
    if (error) return { user: null, error: translateAuthError(error.message) }
    if (!data.user) return { user: null, error: 'No se pudo iniciar sesión.' }
    const user = mapSupabaseUser(data.user)
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle()
    if (profile && typeof profile.display_name === 'string' && profile.display_name.trim()) {
      user.displayName = profile.display_name.trim()
    }
    return { user }
  }

  // Modo prueba local
  const users = readLocalUsers()
  const match = users.find((u) => u.email === cleanEmail)
  if (!match) return { user: null, error: 'Correo o contraseña incorrectos.' }
  const candidateHash = await hashPassword(password, match.salt)
  if (candidateHash !== match.passwordHash) {
    return { user: null, error: 'Correo o contraseña incorrectos.' }
  }
  localStorage.setItem(LOCAL_SESSION_KEY, match.id)
  return { user: toLocalAuthUser(match) }
}

export async function signOutAccount(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut().catch(() => {})
    return
  }
  try {
    localStorage.removeItem(LOCAL_SESSION_KEY)
  } catch {
    /* ignore */
  }
}

export async function updateAccountDisplayName(
  userId: string,
  displayName: string
): Promise<{ ok: boolean; error?: string }> {
  const clean = displayName.trim()
  if (!clean) return { ok: false, error: 'El nombre no puede estar vacío.' }

  if (isSupabaseConfigured && supabase) {
    const { error: authErr } = await supabase.auth.updateUser({
      data: { display_name: clean }
    })
    if (authErr) return { ok: false, error: translateAuthError(authErr.message) }
    const { error: profErr } = await supabase
      .from('profiles')
      .update({ display_name: clean, updated_at: new Date().toISOString() })
      .eq('id', userId)
    if (profErr) return { ok: false, error: translateAuthError(profErr.message) }
    return { ok: true }
  }

  const users = readLocalUsers()
  const next = users.map((u) => (u.id === userId ? { ...u, displayName: clean } : u))
  writeLocalUsers(next)
  return { ok: true }
}

export async function requestPasswordResetEmail(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = normEmail(email)
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Introduce un correo electrónico válido.' }
  }
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail)
    if (error) return { ok: false, error: translateAuthError(error.message) }
    return { ok: true }
  }
  return {
    ok: false,
    error: 'La recuperación por correo estará disponible al conectar Supabase en producción.'
  }
}
