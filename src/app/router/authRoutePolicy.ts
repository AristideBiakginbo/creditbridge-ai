export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error'

export type AuthRouteState =
  | { kind: 'loading' }
  | { kind: 'allow' }
  | { kind: 'profile-error' }
  | { kind: 'redirect'; to: '/login' | '/register' | '/onboarding' | '/verify-email' | '/app/dashboard'; state?: { from: string } }

export function guestRouteDecision(input: {
  isLoading: boolean
  isAuthenticated: boolean
  profileStatus: ProfileStatus
  onboardingCompleted: boolean
}): AuthRouteState {
  if (input.isLoading) return { kind: 'loading' }
  if (input.isAuthenticated && input.profileStatus === 'loading') return { kind: 'loading' }
  if (input.isAuthenticated && input.profileStatus === 'error') return { kind: 'profile-error' }
  if (input.isAuthenticated && input.onboardingCompleted) {
    return { kind: 'redirect', to: '/app/dashboard' }
  }
  if (input.isAuthenticated) return { kind: 'redirect', to: '/onboarding' }
  return { kind: 'allow' }
}

export function workspaceRouteDecision(input: {
  isLoading: boolean
  isAuthenticated: boolean
  profileStatus: ProfileStatus
  onboardingCompleted: boolean
  passwordProvider: boolean
  emailVerified: boolean
  from: string
}): AuthRouteState {
  if (input.isLoading) return { kind: 'loading' }
  if (input.isAuthenticated && input.profileStatus === 'loading') return { kind: 'loading' }
  if (!input.isAuthenticated) {
    return { kind: 'redirect', to: '/login', state: { from: input.from } }
  }
  if (input.passwordProvider && !input.emailVerified) {
    return { kind: 'redirect', to: '/verify-email' }
  }
  if (input.profileStatus === 'error') return { kind: 'profile-error' }
  if (!input.onboardingCompleted) return { kind: 'redirect', to: '/onboarding' }
  return { kind: 'allow' }
}

export function onboardingRouteDecision(input: {
  isLoading: boolean
  isAuthenticated: boolean
  profileStatus: ProfileStatus
  onboardingCompleted: boolean
  passwordProvider: boolean
  emailVerified: boolean
}): AuthRouteState {
  if (input.isLoading) return { kind: 'loading' }
  if (input.isAuthenticated && input.profileStatus === 'loading') return { kind: 'loading' }
  if (!input.isAuthenticated) {
    return { kind: 'redirect', to: '/login', state: { from: '/onboarding' } }
  }
  if (input.passwordProvider && !input.emailVerified) {
    return { kind: 'redirect', to: '/verify-email' }
  }
  if (input.profileStatus === 'error') return { kind: 'profile-error' }
  if (input.onboardingCompleted) return { kind: 'redirect', to: '/app/dashboard' }
  return { kind: 'allow' }
}

export function verificationRouteDecision(input: {
  isLoading: boolean
  isAuthenticated: boolean
  passwordProvider: boolean
  emailVerified: boolean
  onboardingCompleted: boolean
}): AuthRouteState {
  if (input.isLoading) return { kind: 'loading' }
  if (!input.isAuthenticated) return { kind: 'redirect', to: '/login' }
  if (!input.passwordProvider || input.emailVerified) {
    return {
      kind: 'redirect',
      to: input.onboardingCompleted ? '/app/dashboard' : '/onboarding',
    }
  }
  return { kind: 'allow' }
}
