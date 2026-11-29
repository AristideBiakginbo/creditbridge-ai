import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const { CreditBridgeDatabase } = await import('../src/lib/db/database.ts')
const { LocalFinanceRepository } = await import('../src/lib/db/financeRepository.ts')

test('Dexie v3 migration preserves version 2 account and transaction records', async () => {
  const name = `creditbridge-v3-migration-${randomUUID()}`
  const legacy = new Dexie(name)
  legacy.version(1).stores({
    profiles: 'uid, updatedAt',
    businesses: 'id, ownerId, updatedAt',
    transactions: 'id, ownerId, businessId, [ownerId+businessId], transactionDate, type, category, updatedAt, [ownerId+businessId+transactionDate]',
    preferences: 'id, ownerId, updatedAt',
  })
  legacy.version(2).stores({ batches: 'id, ownerId, businessId, createdAt' })
  await legacy.open()
  await legacy.transactions.add({
    id: 'existing-transaction',
    ownerId: 'owner-a',
    businessId: 'business-a',
    type: 'expense',
    amountMinor: 1250,
    currency: 'MAD',
    category: 'supplies',
    description: 'Existing local record',
    transactionDate: '2026-01-10',
    source: 'manual',
    createdAt: 1,
    updatedAt: 1,
    schemaVersion: 1,
  })
  legacy.close()

  const upgraded = new CreditBridgeDatabase(name)
  await upgraded.open()
  try {
    assert.equal((await upgraded.transactions.get('existing-transaction'))?.description, 'Existing local record')
    assert.equal(await upgraded.budgets.count(), 0)
    assert.equal(await upgraded.savingsGoals.count(), 0)
    assert.equal(await upgraded.obligations.count(), 0)
  } finally {
    upgraded.close()
    await upgraded.delete()
  }
})

test('local finance records persist and isolate owners and businesses', async () => {
  const database = new CreditBridgeDatabase(`creditbridge-finance-${randomUUID()}`)
  await database.open()
  try {
    const alice = new LocalFinanceRepository('alice', 'shop-a', database)
    const aliceOtherBusiness = new LocalFinanceRepository('alice', 'shop-b', database)
    const bob = new LocalFinanceRepository('bob', 'shop-a', database)

    const budget = await alice.createBudget({
      name: 'Monthly stock',
      category: 'stock',
      currency: 'MAD',
      monthlyLimitMinor: 250000,
      alertThresholdPercent: 80,
    })
    assert.equal((await aliceOtherBusiness.listBudgets()).length, 0)
    assert.equal((await bob.listBudgets()).length, 0)
    await assert.rejects(
      bob.removeBudget(budget.id),
      /not available in this workspace/,
    )
    await assert.rejects(
      alice.createBudget({
        name: 'Duplicate stock',
        category: 'stock',
        currency: 'MAD',
        monthlyLimitMinor: 100000,
        alertThresholdPercent: 75,
      }),
      /already exists/,
    )

    const goal = await alice.createGoal({
      name: 'Market stall',
      targetMinor: 400000,
      currency: 'MAD',
      dueDate: '2026-12-31',
    })
    await alice.contribute(goal.id, {
      amountMinor: 100000,
      currency: 'MAD',
      contributionDate: '2026-01-12',
    })
    assert.equal((await alice.listContributions()).length, 1)
    await assert.rejects(alice.removeGoal(goal.id), /cannot be deleted/)
    await assert.rejects(
      bob.contribute(goal.id, {
        amountMinor: 1000,
        currency: 'MAD',
        contributionDate: '2026-01-12',
      }),
      /not available in this workspace/,
    )

    const obligation = await alice.createObligation({
      direction: 'receivable',
      counterparty: 'Market customer',
      description: 'Invoice',
      originalAmountMinor: 10000,
      currency: 'MAD',
      dueDate: '2026-02-01',
    })
    await alice.settle(obligation.id, {
      amountMinor: 4000,
      currency: 'MAD',
      settlementDate: '2026-01-20',
    })
    await assert.rejects(
      alice.settle(obligation.id, {
        amountMinor: 6001,
        currency: 'MAD',
        settlementDate: '2026-01-21',
      }),
      /cannot exceed the remaining amount/,
    )
    await assert.rejects(alice.removeObligation(obligation.id), /cannot be deleted/)
    assert.equal((await alice.listSettlements()).length, 1)

    await alice.dismissNotification('budget:one:2026-01:threshold')
    assert.equal((await alice.listDismissals()).length, 1)
    assert.equal((await aliceOtherBusiness.listDismissals()).length, 0)
    assert.equal((await bob.listDismissals()).length, 0)
  } finally {
    database.close()
    await database.delete()
  }
})

test('local account deletion removes new finance records without deleting another owner', async () => {
  const database = new CreditBridgeDatabase(`creditbridge-finance-delete-${randomUUID()}`)
  await database.open()
  try {
    const alice = new LocalFinanceRepository('alice', 'shop-a', database)
    const bob = new LocalFinanceRepository('bob', 'shop-b', database)
    await alice.createBudget({
      name: 'Alice budget',
      category: 'all',
      currency: 'MAD',
      monthlyLimitMinor: 30000,
      alertThresholdPercent: 80,
    })
    await bob.createBudget({
      name: 'Bob budget',
      category: 'all',
      currency: 'MAD',
      monthlyLimitMinor: 40000,
      alertThresholdPercent: 90,
    })
    const goal = await alice.createGoal({ name: 'Alice goal', targetMinor: 5000, currency: 'MAD' })
    await alice.contribute(goal.id, {
      amountMinor: 1000,
      currency: 'MAD',
      contributionDate: '2026-01-01',
    })
    const obligation = await alice.createObligation({
      direction: 'payable',
      counterparty: 'Supplier',
      description: 'Invoice',
      originalAmountMinor: 2000,
      currency: 'MAD',
      dueDate: '2026-02-01',
    })
    await alice.settle(obligation.id, {
      amountMinor: 1000,
      currency: 'MAD',
      settlementDate: '2026-01-02',
    })
    await alice.dismissNotification('goal:alice:due')

    const { AccountTransactionRepository } = await import('../src/lib/db/transactionRepository.ts')
    await new AccountTransactionRepository('alice', 'shop-a', database).clearLocalData()
    assert.equal((await alice.listBudgets()).length, 0)
    assert.equal((await alice.listGoals()).length, 0)
    assert.equal((await alice.listContributions()).length, 0)
    assert.equal((await alice.listObligations()).length, 0)
    assert.equal((await alice.listSettlements()).length, 0)
    assert.equal((await alice.listDismissals()).length, 0)
    assert.equal((await bob.listBudgets()).length, 1)
  } finally {
    database.close()
    await database.delete()
  }
})
