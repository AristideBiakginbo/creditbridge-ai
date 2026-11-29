import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const {
  guestRouteDecision,
  workspaceRouteDecision,
  onboardingRouteDecision,
  verificationRouteDecision,
} = await import('../src/app/router/authRoutePolicy.ts')

test('unauthenticated login and registration routes remain public', () => {
  const login = guestRouteDecision({
    isLoading: false,
    isAuthenticated: false,
    profileStatus: 'idle',
    onboardingCompleted: false,
  })
  assert.equal(login.kind, 'allow')

  const register = guestRouteDecision({
    isLoading: false,
    isAuthenticated: false,
    profileStatus: 'idle',
    onboardingCompleted: false,
  })
  assert.equal(register.kind, 'allow')
})

test('protected routes redirect unauthenticated users to login with a safe return path', () => {
  const result = workspaceRouteDecision({
    isLoading: false,
    isAuthenticated: false,
    profileStatus: 'idle',
    onboardingCompleted: false,
    passwordProvider: false,
    emailVerified: false,
    from: '/app/assistant',
  })
  assert.deepEqual(result, {
    kind: 'redirect',
    to: '/login',
    state: { from: '/app/assistant' },
  })
})

test('authentication initialization and profile loading use visible loading states', () => {
  assert.deepEqual(
    guestRouteDecision({
      isLoading: true,
      isAuthenticated: false,
      profileStatus: 'idle',
      onboardingCompleted: false,
    }),
    { kind: 'loading' },
  )
  assert.deepEqual(
    workspaceRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      profileStatus: 'loading',
      onboardingCompleted: false,
      passwordProvider: false,
      emailVerified: true,
      from: '/app/dashboard',
    }),
    { kind: 'loading' },
  )
})

test('profile loading failure has an explicit state and never navigates to the same onboarding route', () => {
  const onboarding = onboardingRouteDecision({
    isLoading: false,
    isAuthenticated: true,
    profileStatus: 'error',
    onboardingCompleted: false,
    passwordProvider: false,
    emailVerified: true,
  })
  assert.deepEqual(onboarding, { kind: 'profile-error' })
  assert.notEqual(onboarding.to, '/onboarding')

  const workspace = workspaceRouteDecision({
    isLoading: false,
    isAuthenticated: true,
    profileStatus: 'error',
    onboardingCompleted: false,
    passwordProvider: false,
    emailVerified: true,
    from: '/app/dashboard',
  })
  assert.deepEqual(workspace, { kind: 'profile-error' })
})

test('authenticated onboarding redirects are ordered to prevent circular routes', () => {
  assert.deepEqual(
    onboardingRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      profileStatus: 'ready',
      onboardingCompleted: true,
      passwordProvider: false,
      emailVerified: true,
    }),
    { kind: 'redirect', to: '/app/dashboard' },
  )
  assert.deepEqual(
    onboardingRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      profileStatus: 'ready',
      onboardingCompleted: false,
      passwordProvider: false,
      emailVerified: true,
    }),
    { kind: 'allow' },
  )
  assert.deepEqual(
    workspaceRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      profileStatus: 'ready',
      onboardingCompleted: false,
      passwordProvider: false,
      emailVerified: true,
      from: '/app/dashboard',
    }),
    { kind: 'redirect', to: '/onboarding' },
  )
})

test('email verification and completed onboarding route decisions are consistent', () => {
  assert.deepEqual(
    verificationRouteDecision({
      isLoading: false,
      isAuthenticated: false,
      passwordProvider: true,
      emailVerified: false,
      onboardingCompleted: false,
    }),
    { kind: 'redirect', to: '/login' },
  )
  assert.deepEqual(
    verificationRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      passwordProvider: true,
      emailVerified: false,
      onboardingCompleted: false,
    }),
    { kind: 'allow' },
  )
  assert.deepEqual(
    verificationRouteDecision({
      isLoading: false,
      isAuthenticated: true,
      passwordProvider: true,
      emailVerified: true,
      onboardingCompleted: true,
    }),
    { kind: 'redirect', to: '/app/dashboard' },
  )
})

test('public layout exposes an Outlet and public get-started links avoid protected onboarding', async () => {
  const publicLayout = await readFile(
    new URL('../src/app/layouts/PublicLayout.tsx', import.meta.url),
    'utf8',
  )
  assert.match(publicLayout, /<Outlet\s*\/>/)
  assert.match(publicLayout, /to="\/register"/)
  assert.doesNotMatch(publicLayout, /to="\/onboarding"/)

  const landing = await readFile(
    new URL('../src/features/landing/LandingPage.tsx', import.meta.url),
    'utf8',
  )
  assert.match(landing, /to="\/register"/)
})

test('PWA service worker registration is production-only and footer copy is localized', async () => {
  const pwa = await readFile(
    new URL('../src/components/common/PwaControls.tsx', import.meta.url),
    'utf8',
  )
  assert.match(pwa, /import\.meta\.env\.PROD/)
  assert.doesNotMatch(pwa, /register\(['"]\/sw\.js['"]\)[\s\S]*DEV/)

  const messages = await readFile(
    new URL('../src/i18n/messages.ts', import.meta.url),
    'utf8',
  )
  assert.match(messages, /'footer\.description'/)
  assert.match(messages, /'footer\.product'/)
  assert.match(messages, /'footer\.trust'/)
  assert.match(messages, /'footer\.repository'/)
  assert.match(messages, /'footer\.disclaimer'/)
})
