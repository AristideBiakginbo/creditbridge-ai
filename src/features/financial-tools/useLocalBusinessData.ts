import { useCallback, useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../../app/providers/useAuth'
import { creditBridgeDatabase } from '../../lib/db/database'
import { normalizeBusinessTimeZone } from '../../lib/time/timezone'

export function useLocalBusinessData() {
  const { uid, profile } = useAuth()
  const businessId = profile?.activeBusinessId ?? null
  const business = useLiveQuery(async () => {
    if (!uid || !businessId) return undefined
    const record = await creditBridgeDatabase.businesses.get(businessId)
    if (record?.ownerId !== uid) return undefined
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
  const activeScope = useRef(scopeId)
  useEffect(() => {
    activeScope.current = scopeId
  }, [scopeId])
  const isScopeCurrent = useCallback(
    () => Boolean(scopeId && activeScope.current === scopeId),
    [scopeId],
  )

  return {
    business: business ?? null,
    transactions,
    loading: Boolean(uid && businessId && (business === undefined || queriedTransactions === undefined)),
    scopeId,
    isScopeCurrent,
  }
}
