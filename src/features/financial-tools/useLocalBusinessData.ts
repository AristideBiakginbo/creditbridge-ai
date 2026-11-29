import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../../app/providers/useAuth'
import { creditBridgeDatabase, type LocalBusiness } from '../../lib/db/database'
import { getBusinessProfile } from '../../lib/repositories/businessRepository'
import { normalizeBusinessTimeZone } from '../../lib/time/timezone'

export type WorkspaceStatus =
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

export interface WorkspaceLifecycle {
  status: WorkspaceStatus
  error: string
  retry: () => void
  retryVersion: number
}

function localBusinessErrorCode(error: unknown): string {
  if (
    error instanceof Error
    && 'code' in error
    && typeof error.code === 'string'
  ) {
    return error.code
  }
  return 'network-or-repository-error'
}

export function useLocalBusinessData() {
  const { uid, profile, isLoading, profileStatus } = useAuth()
  const businessId = profile?.activeBusinessId ?? null
  const [retryVersion, setRetryVersion] = useState(0)
  const [remoteLifecycle, setRemoteLifecycle] = useState<{
    scope: string
    status: WorkspaceStatus
    error: string
  }>({ scope: '', status: 'auth-loading', error: '' })
  const requestVersion = useRef(0)
  const activeScope = useRef('')

  const cachedBusiness = useLiveQuery(async () => {
    if (!uid || !businessId) return null
    const record = await creditBridgeDatabase.businesses.get(businessId)
    if (!record || record.ownerId !== uid) return null
    return {
      ...record,
      timezone: normalizeBusinessTimeZone(record.timezone, record.country),
    }
  }, [businessId, uid])

  const queriedTransactions = useLiveQuery(
    () => uid && businessId
      ? creditBridgeDatabase.transactions
        .where('[ownerId+businessId]')
        .equals([uid, businessId])
        .toArray()
      : [],
    [businessId, uid],
  )

  const transactions = (queriedTransactions ?? []).filter((transaction) =>
    transaction.ownerId === uid && transaction.businessId === businessId,
  )
  const scopeId = uid && businessId ? JSON.stringify([uid, businessId]) : ''
  useEffect(() => {
    activeScope.current = scopeId
  }, [scopeId])

  useEffect(() => {
    requestVersion.current += 1
    const thisRequest = requestVersion.current

    if (isLoading) {
      return
    }
    if (!uid) {
      return
    }
    if (profileStatus === 'loading') {
      return
    }
    if (profileStatus === 'error') {
      return
    }
    if (!businessId) {
      return
    }

    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled && activeScope.current === scopeId) {
        setRemoteLifecycle({
          scope: scopeId,
          status: cachedBusiness ? 'workspace-ready' : 'business-loading',
          error: '',
        })
      }
    })

    void getBusinessProfile(uid, businessId)
      .then(async (remote) => {
        if (
          cancelled
          || requestVersion.current !== thisRequest
          || activeScope.current !== scopeId
        ) return
        if (!remote) {
          setRemoteLifecycle({
            scope: scopeId,
            status: 'business-not-found',
            error: 'business-not-found',
          })
          return
        }
        if (remote.ownerId !== uid || remote.id !== businessId) {
          setRemoteLifecycle({
            scope: scopeId,
            status: 'ownership-mismatch',
            error: 'ownership-mismatch',
          })
          return
        }
        const snapshot: LocalBusiness = {
          id: remote.id,
          ownerId: remote.ownerId,
          name: remote.name,
          sector: remote.sector,
          businessType: remote.businessType,
          country: remote.country,
          currency: remote.currency,
          timezone: normalizeBusinessTimeZone(remote.timezone, remote.country),
          financialGoals: remote.financialGoals,
          updatedAt: Date.now(),
          schemaVersion: 1,
        }
        await creditBridgeDatabase.businesses.put(snapshot)
        if (
          cancelled
          || requestVersion.current !== thisRequest
          || activeScope.current !== scopeId
        ) return
        setRemoteLifecycle({ scope: scopeId, status: 'workspace-ready', error: '' })
      })
      .catch((caught) => {
        if (
          cancelled
          || requestVersion.current !== thisRequest
          || activeScope.current !== scopeId
        ) return
        const code = localBusinessErrorCode(caught)
        if (cachedBusiness) {
          setRemoteLifecycle({
            scope: scopeId,
            status: navigator.onLine ? 'recoverable-error' : 'offline-cached',
            error: code,
          })
          return
        }
        setRemoteLifecycle({
          scope: scopeId,
          status: navigator.onLine ? 'recoverable-error' : 'offline-no-cache',
          error: code,
        })
      })

    return () => {
      cancelled = true
    }
  }, [businessId, cachedBusiness, isLoading, profileStatus, retryVersion, scopeId, uid])

  const retry = useCallback(() => {
    setRetryVersion((current) => current + 1)
  }, [])

  const isScopeCurrent = useCallback(
    () => Boolean(scopeId && activeScope.current === scopeId),
    [scopeId],
  )

  const status: WorkspaceStatus = isLoading
    ? 'auth-loading'
    : !uid
      ? 'profile-unavailable'
      : profileStatus === 'loading'
        ? 'profile-loading'
        : profileStatus === 'error'
          ? 'profile-unavailable'
          : !businessId
            ? 'business-not-found'
            : remoteLifecycle.scope === scopeId
              ? remoteLifecycle.status
              : cachedBusiness
                ? 'workspace-ready'
                : 'business-loading'
  const error = status === 'profile-unavailable' && profileStatus === 'error'
    ? 'profile-unavailable'
    : remoteLifecycle.scope === scopeId
      ? remoteLifecycle.error
      : ''

  const loading = [
    'auth-loading',
    'profile-loading',
    'business-loading',
  ].includes(status)

  return {
    business: cachedBusiness ?? null,
    transactions,
    loading,
    status,
    error,
    retry,
    scopeId,
    isScopeCurrent,
  }
}
