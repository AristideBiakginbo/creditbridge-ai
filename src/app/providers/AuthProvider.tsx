import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { auth, signOutUser } from '../../lib/auth/authService'
import { ensureUserProfile, getUserProfile, type UserProfile } from '../../lib/repositories/userRepository'
import { AuthContext } from './authContext'
import { creditBridgeDatabase } from '../../lib/db/database'

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null)
  const [isLoading, setIsLoading] = useState(Boolean(auth))
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileStatus, setProfileStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [authenticationError, setAuthenticationError] = useState(auth ? '' : 'Firebase Authentication is unavailable.')

  const loadProfile = useCallback(async (nextUser: User) => {
    const uid = nextUser.uid
    try {
      const existing = await getUserProfile(uid)
      if (auth?.currentUser?.uid !== uid) return
      if (existing) {
        setProfile(existing)
        await creditBridgeDatabase.profiles.put({
          uid,
          displayName: existing.displayName,
          email: existing.email,
          activeBusinessId: existing.activeBusinessId,
          onboardingCompleted: existing.onboardingCompleted,
          updatedAt: Date.now(),
          schemaVersion: 1,
        })
      } else {
        const initialized = await ensureUserProfile(nextUser)
        if (auth?.currentUser?.uid !== uid) return
        setProfile(initialized)
        await creditBridgeDatabase.profiles.put({
          uid,
          displayName: initialized.displayName,
          email: initialized.email,
          activeBusinessId: initialized.activeBusinessId,
          onboardingCompleted: initialized.onboardingCompleted,
          updatedAt: Date.now(),
          schemaVersion: 1,
        })
      }
      setProfileStatus('ready')
    } catch {
      if (auth?.currentUser?.uid !== uid) return
      try {
        const cached = await creditBridgeDatabase.profiles.get(uid)
        if (!cached) {
          setProfile(null)
          setProfileStatus('error')
          return
        }
        setProfile({
          uid,
          displayName: cached.displayName,
          email: cached.email,
          photoURL: null,
          onboardingCompleted: cached.onboardingCompleted,
          activeBusinessId: cached.activeBusinessId,
          createdAt: null,
          updatedAt: null,
          schemaVersion: 1,
        })
        setProfileStatus('ready')
      } catch {
        setProfile(null)
        setProfileStatus('error')
      }
    }
  }, [])

  useEffect(() => {
    if (!auth) return
    let active = true
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!active) return
        setProfile(null)
        setUser(nextUser)
        setAuthenticationError('')
        setIsLoading(false)
        if (nextUser) {
          setProfileStatus('loading')
          void loadProfile(nextUser)
        }
        else {
          setProfile(null)
          setProfileStatus('idle')
        }
      },
      () => {
        if (!active) return
        setAuthenticationError('The authentication session could not be verified.')
        setIsLoading(false)
      },
    )
    return () => {
      active = false
      unsubscribe()
    }
  }, [loadProfile])

  const refreshProfile = useCallback(async () => {
    if (user) {
      setProfileStatus('loading')
      await loadProfile(user)
    }
  }, [loadProfile, user])

  const refreshUser = useCallback(async () => {
    if (!user) return
    await user.reload()
    setUser(auth?.currentUser ?? user)
  }, [user])

  const signOut = useCallback(async () => {
    setProfile(null)
    setProfileStatus('idle')
    await signOutUser()
  }, [])

  const value = useMemo(() => ({
    user,
    uid: user?.uid ?? null,
    isAuthenticated: Boolean(user),
    isLoading,
    emailVerified: Boolean(user?.emailVerified),
    profile,
    profileStatus,
    authenticationError,
    refreshProfile,
    refreshUser,
    signOut,
  }), [user, isLoading, profile, profileStatus, authenticationError, refreshProfile, refreshUser, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
