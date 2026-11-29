import type { PropsWithChildren } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../providers/useAuth'
import { onboardingRouteDecision } from './authRoutePolicy'
import { RouteProfileError, RouteProfileLoading } from './RouteAuthState'

export function OnboardingGuard({ children }: PropsWithChildren) {
  const { isLoading, isAuthenticated, profile, profileStatus, emailVerified, user } = useAuth()
  const passwordProvider = user?.providerData.some((provider) => provider.providerId === 'password')
  const decision = onboardingRouteDecision({
    isLoading,
    isAuthenticated,
    profileStatus,
    onboardingCompleted: Boolean(profile?.onboardingCompleted),
    passwordProvider: Boolean(passwordProvider),
    emailVerified,
  })
  if (decision.kind === 'loading') return <RouteProfileLoading />
  if (decision.kind === 'profile-error') return <RouteProfileError />
  if (decision.kind === 'redirect') {
    return <Navigate replace to={decision.to} state={decision.state} />
  }
  return children
}
