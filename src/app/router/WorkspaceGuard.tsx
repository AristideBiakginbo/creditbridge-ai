import type { PropsWithChildren } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../providers/useAuth'
import { workspaceRouteDecision } from './authRoutePolicy'
import { RouteProfileError, RouteProfileLoading } from './RouteAuthState'

export function WorkspaceGuard({ children }: PropsWithChildren) {
  const { isLoading, isAuthenticated, profile, profileStatus, emailVerified, user } = useAuth()
  const location = useLocation()
  const passwordProvider = user?.providerData.some((provider) => provider.providerId === 'password')
  const decision = workspaceRouteDecision({
    isLoading,
    isAuthenticated,
    profileStatus,
    onboardingCompleted: Boolean(profile?.onboardingCompleted),
    passwordProvider: Boolean(passwordProvider),
    emailVerified,
    from: location.pathname,
  })
  if (decision.kind === 'loading') return <RouteProfileLoading />
  if (decision.kind === 'profile-error') return <RouteProfileError />
  if (decision.kind === 'redirect') return <Navigate replace to={decision.to} state={decision.state} />
  return children
}
