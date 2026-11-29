import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const { CreditBridgeDatabase } = await import('../src/lib/db/database.ts')
const {
  createLocalBackup,
  parseLocalBackupText,
  previewLocalBackup,
  restoreLocalBackup,
  serializeLocalBackup,
} = await import('../src/lib/backup/localBackup.ts')

const ownerId = 'owner-a'
const businessId = 'business-a'

const business = {
  id: businessId,
  ownerId,
  name: 'Kora Goods',
  sector: 'Retail',
  businessType: 'sole-trader',
  country: 'Morocco',
  currency: 'MAD',
  timezone: 'Africa/Casablanca',
  financialGoals: [],
  updatedAt: 1,
  schemaVersion: 1,
}

const now = 1

async function seed(database) {
  await database.transactions.add({
    id: 'transaction-a',
    ownerId,
    businessId,
    type: 'expense',
    amountMinor: 1250,
    currency: 'MAD',
    category: 'supplies',
    description: 'Backup fixture',
    transactionDate: '2026-01-10',
    source: 'manual',
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  })
  await database.budgets.add({
    id: 'budget-a',
    ownerId,
    businessId,
    name: 'Monthly stock',
    category: 'supplies',
    currency: 'MAD',
    monthlyLimitMinor: 10000,
    alertThresholdPercent: 80,
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  })
  await database.savingsGoals.add({
    id: 'goal-a',
    ownerId,
    businessId,
    name: 'Equipment',
    targetMinor: 50000,
    currency: 'MAD',
    dueDate: '2026-12-31',
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  })
  await database.savingsContributions.add({
    id: 'contribution-a',
    ownerId,
    businessId,
    goalId: 'goal-a',
    amountMinor: 5000,
    currency: 'MAD',
    contributionDate: '2026-01-11',
    createdAt: now,
    schemaVersion: 1,
  })
  await database.obligations.add({
    id: 'obligation-a',
    ownerId,
    businessId,
    direction: 'receivable',
    counterparty: 'Customer',
    description: 'Invoice',
    originalAmountMinor: 20000,
    currency: 'MAD',
    dueDate: '2026-02-01',
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  })
  await database.settlements.add({
    id: 'settlement-a',
    ownerId,
    businessId,
    obligationId: 'obligation-a',
    amountMinor: 5000,
    currency: 'MAD',
    settlementDate: '2026-01-20',
    createdAt: now,
    schemaVersion: 1,
  })
}

test('backup export is versioned, account-independent, and includes all local finance records', async () => {
  const database = new CreditBridgeDatabase(`creditbridge-backup-export-${randomUUID()}`)
  await database.open()
  try {
    await seed(database)
    const backup = await createLocalBackup(
      ownerId,
      business,
      [{ role: 'user', text: 'How is the business doing?' }],
      database,
    )

    assert.equal(backup.kind, 'creditbridge-local-financial-backup')
    assert.equal(backup.schemaVersion, 1)
    assert.ok(backup.generatedAt)
    assert.deepEqual(backup.conversationHistory, [
      { role: 'user', text: 'How is the business doing?' },
    ])
    assert.equal(backup.data.transactions.length, 1)
    assert.equal(backup.data.budgets.length, 1)
    assert.equal(backup.data.savingsGoals.length, 1)
    assert.equal(backup.data.contributions.length, 1)
    assert.equal(backup.data.obligations.length, 1)
    assert.equal(backup.data.settlements.length, 1)
    assert.doesNotMatch(serializeLocalBackup(backup), /ownerId|businessId|password|auth|appCheck|token/i)

    const parsed = parseLocalBackupText(serializeLocalBackup(backup))
    const preview = previewLocalBackup(parsed)
    assert.equal(preview.counts.transactions, 1)
    assert.equal(preview.counts.conversationMessages, 1)
  } finally {
    database.close()
    await database.delete()
  }
})

test('malformed, incompatible, duplicate and dangling relationship backups are rejected', async () => {
  assert.throws(
    () => parseLocalBackupText('{bad json'),
    /not valid JSON/,
  )
  assert.throws(
    () => parseLocalBackupText(JSON.stringify({ kind: 'other', schemaVersion: 99 })),
    /Invalid input|malformed|incompatible|kind|schemaVersion/,
  )

  const duplicate = {
    kind: 'creditbridge-local-financial-backup',
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    business: { name: 'Test', country: 'Morocco', currency: 'MAD' },
    data: {
      transactions: [],
      budgets: [],
      savingsGoals: [],
      contributions: [],
      obligations: [],
      settlements: [],
    },
  }
  const dangling = {
    ...duplicate,
    data: {
      ...duplicate.data,
      contributions: [{
        id: 'contribution-a',
        goalId: 'missing-goal',
        amountMinor: 100,
        currency: 'MAD',
        contributionDate: '2026-01-01',
        createdAt: 1,
        schemaVersion: 1,
      }],
    },
  }
  assert.throws(
    () => parseLocalBackupText(JSON.stringify(dangling)),
    /missing savings goal/,
  )

  const duplicateRecord = {
    ...duplicate,
    data: {
      ...duplicate.data,
      transactions: [
        {
          id: 'same',
          type: 'income',
          amountMinor: 100,
          currency: 'MAD',
          category: 'sales',
          description: 'First',
          transactionDate: '2026-01-01',
          source: 'manual',
          createdAt: 1,
          updatedAt: 1,
          schemaVersion: 1,
        },
        {
          id: 'same',
          type: 'income',
          amountMinor: 100,
          currency: 'MAD',
          category: 'sales',
          description: 'Second',
          transactionDate: '2026-01-02',
          source: 'manual',
          createdAt: 1,
          updatedAt: 1,
          schemaVersion: 1,
        },
      ],
    },
  }
  assert.throws(
    () => parseLocalBackupText(JSON.stringify(duplicateRecord)),
    /Duplicate record identifiers/,
  )
})

test('restore is account and business scoped and repeated imports preserve existing duplicates', async () => {
  const database = new CreditBridgeDatabase(`creditbridge-backup-restore-${randomUUID()}`)
  await database.open()
  try {
    await seed(database)
    const backup = await createLocalBackup(ownerId, business, [], database)
    await database.transactions.clear()
    await database.budgets.clear()
    await database.savingsGoals.clear()
    await database.savingsContributions.clear()
    await database.obligations.clear()
    await database.settlements.clear()

    const targetBusiness = { ...business, id: 'business-a-restored', ownerId: 'owner-restored' }
    const wrongOwnerTarget = { ...targetBusiness, ownerId: 'owner-other' }
    await assert.rejects(
      restoreLocalBackup('owner-restored', wrongOwnerTarget, backup, database),
      /matching authenticated owner/,
    )

    const first = await restoreLocalBackup('owner-restored', targetBusiness, backup, database)
    assert.equal(first.imported, 6)
    assert.equal(first.skippedDuplicates, 0)

    const restoredTransaction = await database.transactions.get('transaction-a')
    assert.equal(restoredTransaction.ownerId, 'owner-restored')
    assert.equal(restoredTransaction.businessId, 'business-a-restored')
    assert.equal((await database.savingsContributions.get('contribution-a')).goalId, 'goal-a')
    assert.equal((await database.settlements.get('settlement-a')).obligationId, 'obligation-a')

    const repeated = await restoreLocalBackup('owner-restored', targetBusiness, backup, database)
    assert.equal(repeated.imported, 0)
    assert.equal(repeated.skippedDuplicates, 6)
  } finally {
    database.close()
    await database.delete()
  }
})

test('identifier collision outside the target account is rejected and rollback leaves no partial records', async () => {
  const database = new CreditBridgeDatabase(`creditbridge-backup-account-${randomUUID()}`)
  await database.open()
  try {
    await database.transactions.add({
      id: 'foreign-transaction',
      ownerId: 'other-owner',
      businessId: 'other-business',
      type: 'expense',
      amountMinor: 100,
      currency: 'MAD',
      category: 'supplies',
      description: 'Foreign',
      transactionDate: '2026-01-01',
      source: 'manual',
      createdAt: 1,
      updatedAt: 1,
      schemaVersion: 1,
    })
    const backup = parseLocalBackupText(JSON.stringify({
      kind: 'creditbridge-local-financial-backup',
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      business: { name: 'Target', country: 'Morocco', currency: 'MAD' },
      data: {
        transactions: [{
          id: 'foreign-transaction',
          type: 'expense',
          amountMinor: 100,
          currency: 'MAD',
          category: 'supplies',
          description: 'Imported',
          transactionDate: '2026-01-01',
          source: 'manual',
          createdAt: 1,
          updatedAt: 1,
          schemaVersion: 1,
        }],
        budgets: [],
        savingsGoals: [],
        contributions: [],
        obligations: [],
        settlements: [],
      },
    }))

    await assert.rejects(
      restoreLocalBackup(ownerId, business, backup, database),
      /identifier that belongs outside/,
    )
    assert.equal(await database.transactions.count(), 1)

    const rollbackBackup = parseLocalBackupText(JSON.stringify({
      kind: 'creditbridge-local-financial-backup',
      schemaVersion: 1,
      generatedAt: '2026-01-01T00:00:00.000Z',
      business: { name: 'Target', country: 'Morocco', currency: 'MAD' },
      data: {
        transactions: [{
          id: 'rollback-transaction',
          type: 'income',
          amountMinor: 100,
          currency: 'MAD',
          category: 'sales',
          description: 'Before forced failure',
          transactionDate: '2026-01-01',
          source: 'manual',
          createdAt: 1,
          updatedAt: 1,
          schemaVersion: 1,
        }],
        budgets: [{
          id: 'rollback-budget',
          name: 'Forced rollback',
          category: 'supplies',
          currency: 'MAD',
          monthlyLimitMinor: 1000,
          alertThresholdPercent: 80,
          createdAt: 1,
          updatedAt: 1,
          schemaVersion: 1,
        }],
        savingsGoals: [],
        contributions: [],
        obligations: [],
        settlements: [],
      },
    }))

    const failBudget = (_primaryKey, record) => {
      if (record.id === 'rollback-budget') throw new Error('forced rollback')
    }
    database.budgets.hook('creating', failBudget)
    try {
      await assert.rejects(
        restoreLocalBackup(ownerId, business, rollbackBackup, database),
        /forced rollback/,
      )
    } finally {
      database.budgets.hook('creating').unsubscribe(failBudget)
    }
    assert.equal(await database.transactions.get('rollback-transaction'), undefined)
    assert.equal(await database.budgets.get('rollback-budget'), undefined)
  } finally {
    database.close()
    await database.delete()
  }
})
