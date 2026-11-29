export type WorkspacePolicyStatus =
  | 'auth-loading'
  | 'profile-loading'
  | 'profile-unavailable'
  | 'business-loading'
  | 'business-not-found'
  | 'ownership-mismatch'
  | 'workspace-ready'
  | 'offline-cached'
  | 'offline-no-cache'
  | 'recoverable-error'

export interface WorkspacePolicyInput {
  isLoading: boolean
  uid: string | null
  profileStatus: 'idle' | 'loading' | 'ready' | 'error'
  activeBusinessId: string | null
  cachedBusinessOwnerId: string | null
  remoteBusinessFound: boolean | null
  remoteOwnerId: string | null
  remoteBusinessId: string | null
  online: boolean
}

export function resolveWorkspacePolicy(input: WorkspacePolicyInput): WorkspacePolicyStatus {
  if (input.isLoading) return 'auth-loading'
  if (!input.uid) return 'profile-unavailable'
  if (input.profileStatus === 'loading') return 'profile-loading'
  if (input.profileStatus === 'error') return 'profile-unavailable'
  if (!input.activeBusinessId) return 'business-not-found'
  if (
    input.cachedBusinessOwnerId
    && input.cachedBusinessOwnerId !== input.uid
  ) return 'ownership-mismatch'
  if (input.remoteBusinessFound === null) {
    if (input.cachedBusinessOwnerId) {
      return input.online ? 'recoverable-error' : 'offline-cached'
    }
    return input.online ? 'recoverable-error' : 'offline-no-cache'
  }
  if (!input.remoteBusinessFound) return 'business-not-found'
  if (
    input.remoteOwnerId !== input.uid
    || input.remoteBusinessId !== input.activeBusinessId
  ) return 'ownership-mismatch'
  return 'workspace-ready'
}
