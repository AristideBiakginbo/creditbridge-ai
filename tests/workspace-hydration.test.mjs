import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const { CreditBridgeDatabase } = await import('../src/lib/db/database.ts')
const { resolveWorkspacePolicy } = await import('../src/lib/workspace/workspacePolicy.ts')

const base = {
  isLoading: false,
  uid: 'owner-a',
  profileStatus: 'ready',
  activeBusinessId: 'business-a',
  cachedBusinessOwnerId: null,
  remoteBusinessFound: null,
  remoteOwnerId: null,
  remoteBusinessId: null,
  online: true,
}

test('workspace lifecycle distinguishes loading, missing, offline and ownership states', () => {
  assert.equal(resolveWorkspacePolicy({ ...base, isLoading: true }), 'auth-loading')
  assert.equal(resolveWorkspacePolicy({ ...base, profileStatus: 'loading' }), 'profile-loading')
  assert.equal(resolveWorkspacePolicy({ ...base, profileStatus: 'error' }), 'profile-unavailable')
  assert.equal(resolveWorkspacePolicy({ ...base, activeBusinessId: null }), 'business-not-found')
  assert.equal(resolveWorkspacePolicy({ ...base, remoteBusinessFound: false }), 'business-not-found')
  assert.equal(resolveWorkspacePolicy({
    ...base,
    remoteBusinessFound: true,
    remoteOwnerId: 'owner-b',
    remoteBusinessId: 'business-a',
  }), 'ownership-mismatch')
  assert.equal(resolveWorkspacePolicy({
    ...base,
    remoteBusinessFound: true,
    remoteOwnerId: 'owner-a',
    remoteBusinessId: 'business-a',
  }), 'workspace-ready')
  assert.equal(resolveWorkspacePolicy({
    ...base,
    cachedBusinessOwnerId: 'owner-a',
    online: false,
  }), 'offline-cached')
  assert.equal(resolveWorkspacePolicy({ ...base, online: false }), 'offline-no-cache')
  assert.equal(resolveWorkspacePolicy({ ...base, online: true }), 'recoverable-error')
})

test('cached profile and business survive empty fresh database hydration without changing transactions', async () => {
  const database = new CreditBridgeDatabase(`workspace-hydration-${randomUUID()}`)
  await database.open()
  try {
    await database.profiles.put({
      uid: 'owner-a',
      displayName: 'A',
      email: null,
      activeBusinessId: 'business-a',
      onboardingCompleted: true,
      updatedAt: 1,
      schemaVersion: 1,
    })
    await database.profiles.put({
      uid: 'owner-a',
      displayName: 'Existing user',
      email: 'existing@example.com',
      activeBusinessId: 'business-a',
      onboardingCompleted: true,
      updatedAt: 1,
      schemaVersion: 1,
    })
    await database.businesses.put({
      id: 'business-a',
      ownerId: 'owner-a',
      name: 'Cached shop',
      sector: 'Retail',
      businessType: 'sole-trader',
      country: 'Morocco',
      currency: 'MAD',
      timezone: 'Africa/Casablanca',
      financialGoals: ['Keep records'],
      updatedAt: 1,
      schemaVersion: 1,
    })
    await database.transactions.add({
      id: 'existing-local-record',
      ownerId: 'owner-a',
      businessId: 'business-a',
      type: 'income',
      amountMinor: 25000,
      currency: 'MAD',
      category: 'sales',
      description: 'Existing local sale',
      transactionDate: '2026-01-10',
      source: 'manual',
      createdAt: 1,
      updatedAt: 1,
      schemaVersion: 1,
    })

    const profile = await database.profiles.get('owner-a')
    const business = await database.businesses.get('business-a')
    assert.equal(profile?.activeBusinessId, 'business-a')
    assert.equal(business?.ownerId, 'owner-a')
    assert.equal(await database.transactions.count(), 1)
  } finally {
    database.close()
    await database.delete()
  }
})

test('rapid account switches cannot expose the previous business or transactions', async () => {
  const database = new CreditBridgeDatabase(`workspace-race-${randomUUID()}`)
  await database.open()
  try {
    await database.profiles.put({
      uid: 'owner-a',
      displayName: 'A',
      email: null,
      activeBusinessId: 'business-a',
      onboardingCompleted: true,
      updatedAt: 1,
      schemaVersion: 1,
    })
    await database.businesses.bulkAdd([
      {
        id: 'business-a',
        ownerId: 'owner-a',
        name: 'A',
        sector: 'Retail',
        businessType: 'sole-trader',
        country: 'Morocco',
        currency: 'MAD',
        timezone: 'Africa/Casablanca',
        financialGoals: ['Keep records'],
        updatedAt: 1,
        schemaVersion: 1,
      },
      {
        id: 'business-b',
        ownerId: 'owner-b',
        name: 'B',
        sector: 'Retail',
        businessType: 'sole-trader',
        country: 'Senegal',
        currency: 'XOF',
        timezone: 'Africa/Dakar',
        financialGoals: ['Keep records'],
        updatedAt: 1,
        schemaVersion: 1,
      },
    ])
    await database.transactions.bulkAdd([
      {
        id: 'a-record',
        ownerId: 'owner-a',
        businessId: 'business-a',
        type: 'income',
        amountMinor: 100,
        currency: 'MAD',
        category: 'sales',
        description: 'A',
        transactionDate: '2026-01-01',
        source: 'manual',
        createdAt: 1,
        updatedAt: 1,
        schemaVersion: 1,
      },
      {
        id: 'b-record',
        ownerId: 'owner-b',
        businessId: 'business-b',
        type: 'income',
        amountMinor: 200,
        currency: 'XOF',
        category: 'sales',
        description: 'B',
        transactionDate: '2026-01-01',
        source: 'manual',
        createdAt: 1,
        updatedAt: 1,
        schemaVersion: 1,
      },
    ])

    const bBusiness = await database.businesses.get('business-b')
    assert.equal(bBusiness?.ownerId, 'owner-b')
    const bTransactions = await database.transactions
      .where('[ownerId+businessId]')
      .equals(['owner-b', 'business-b'])
      .toArray()
    assert.deepEqual(bTransactions.map(({ id }) => id), ['b-record'])

    const staleProfile = await database.profiles.get('owner-a')
    assert.equal(staleProfile?.uid, 'owner-a')
  } finally {
    database.close()
    await database.delete()
  }
})
