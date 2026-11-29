import type { PropsWithChildren } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../providers/useAuth'
import { guestRouteDecision } from './authRoutePolicy'
import { RouteProfileError, RouteProfileLoading } from './RouteAuthState'

export function GuestRoute({ children }: PropsWithChildren) {
  const { isLoading, isAuthenticated, profile, profileStatus } = useAuth()
  const decision = guestRouteDecision({
    isLoading,
    isAuthenticated,
    profileStatus,
    onboardingCompleted: Boolean(profile?.onboardingCompleted),
  })
  if (decision.kind === 'loading') return <RouteProfileLoading />
  if (decision.kind === 'profile-error') return <RouteProfileError />
  if (decision.kind === 'redirect') return <Navigate replace to={decision.to} />
  return <>{children}</>
}
