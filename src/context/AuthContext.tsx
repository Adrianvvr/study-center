import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { AuthUser } from '../shared/types'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import {
  getCurrentSessionUser,
  requestPasswordResetEmail,
  signInAccount,
  signOutAccount,
  signUpAccount,
  updateAccountDisplayName,
  type SignInInput,
  type SignInResult,
  type SignUpInput
} from '../lib/authService'
import { primePersistedBatch } from '../hooks/usePersistedState'
import { setPdfStoreScope } from '../lib/pdfStore'
import { platformAdapter } from '../services/platformAdapter'

interface AuthCtx {
  user: AuthUser | null
  loading: boolean
  isCloudConfigured: boolean
  signIn: (input: SignInInput) => Promise<SignInResult>
  signUp: (input: SignUpInput) => Promise<SignInResult>
  signOut: () => Promise<void>
  updateDisplayName: (name: string) => Promise<{ ok: boolean; error?: string }>
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>
}

const Ctx = createContext<AuthCtx | null>(null)

async function applyUserScope(userId: string | null): Promise<void> {
  setPdfStoreScope(userId)
  try {
    const data = await platformAdapter.store.setScope(userId)
    primePersistedBatch(data)
  } catch {
    primePersistedBatch(null)
  }
}

export function AuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    getCurrentSessionUser()
      .then(async (u) => {
        if (cancelled) return
        if (u) await applyUserScope(u.id)
        if (!cancelled) {
          setUser(u)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        cancelled = true
      }
    }

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (cancelled) return
      if (event === 'SIGNED_OUT' || !session?.user) {
        await applyUserScope(null)
        if (!cancelled) setUser(null)
        return
      }
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN') {
        const nextUser = await getCurrentSessionUser()
        if (nextUser) await applyUserScope(nextUser.id)
        if (!cancelled) setUser(nextUser)
      }
    })

    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (input: SignInInput): Promise<SignInResult> => {
    const res = await signInAccount(input)
    if (res.user) {
      await applyUserScope(res.user.id)
      setUser(res.user)
    }
    return res
  }, [])

  const signUp = useCallback(async (input: SignUpInput): Promise<SignInResult> => {
    const res = await signUpAccount(input)
    if (res.user) {
      await applyUserScope(res.user.id)
      setUser(res.user)
    }
    return res
  }, [])

  const signOut = useCallback(async (): Promise<void> => {
    await signOutAccount()
    await applyUserScope(null)
    setUser(null)
  }, [])

  const updateDisplayName = useCallback(
    async (name: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user) return { ok: false, error: 'No hay sesión activa.' }
      const res = await updateAccountDisplayName(user.id, name)
      if (res.ok) {
        setUser((prev) => (prev ? { ...prev, displayName: name.trim() } : prev))
      }
      return res
    },
    [user]
  )

  const requestPasswordReset = useCallback(
    (email: string) => requestPasswordResetEmail(email),
    []
  )

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      isCloudConfigured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
      updateDisplayName,
      requestPasswordReset
    }),
    [user, loading, signIn, signUp, signOut, updateDisplayName, requestPasswordReset]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return c
}
