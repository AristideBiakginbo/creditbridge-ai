import type { PropsWithChildren } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../providers/useAuth'
import { verificationRouteDecision } from './authRoutePolicy'
import { RouteProfileLoading } from './RouteAuthState'

export function VerificationGuard({ children }: PropsWithChildren) {
  const { isLoading, isAuthenticated, emailVerified, user, profile } = useAuth()
  const passwordProvider = user?.providerData.some((provider) => provider.providerId === 'password')
  const decision = verificationRouteDecision({
    isLoading,
    isAuthenticated,
    passwordProvider: Boolean(passwordProvider),
    emailVerified,
    onboardingCompleted: Boolean(profile?.onboardingCompleted),
  })
  if (decision.kind === 'loading') return <RouteProfileLoading />
  if (decision.kind === 'redirect') {
    return <Navigate replace to={decision.to} />
  }
  return children
}
