import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAdvancedAnalytics, groupAnalyticsActivityByDay } from '../src/lib/finance/advancedAnalytics.ts'
import { buildPrivateCoachContext } from '../src/lib/finance/coachContext.ts'
import { deriveLocalReminders } from '../src/lib/finance/localReminders.ts'

const business = {
  id: 'business-a',
  ownerId: 'owner-a',
  timezone: 'Africa/Casablanca',
}

function transaction(overrides = {}) {
  return {
    id: 'transaction-a',
    ownerId: 'owner-a',
    businessId: 'business-a',
    type: 'income',
    amountMinor: 12500,
    currency: 'MAD',
    category: 'sales',
    description: 'Private merchant detail',
    transactionDate: '2026-03-01',
    source: 'manual',
    createdAt: 0,
    updatedAt: 0,
    schemaVersion: 1,
    ...overrides,
  }
}

test('coach context is limited to the business timezone window and omits transaction details', () => {
  const records = [
    transaction(),
    transaction({
      id: 'expense-a',
      type: 'expense',
      amountMinor: 3000,
      category: 'supplies',
      description: 'Private receipt description',
      transactionDate: '2026-03-02',
    }),
    transaction({ id: 'old', transactionDate: '2026-01-30' }),
    transaction({ id: 'other-business', businessId: 'business-b' }),
    transaction({ id: 'other-owner', ownerId: 'owner-b' }),
  ]
  const context = buildPrivateCoachContext(
    records,
    business,
    'en',
    new Date('2026-03-30T23:30:00Z'),
  )

  assert.match(context, /2026-03-02 through 2026-03-31/)
  assert.match(context, /MAD:/)
  assert.match(context, /transactions 1/)
  assert.doesNotMatch(context, /Private merchant detail|Private receipt description/)
  assert.doesNotMatch(context, /other-business|other-owner/)
})

test('coach context uses the documented business-local day at UTC midnight boundaries', () => {
  const context = buildPrivateCoachContext(
    [transaction({ transactionDate: '2026-01-02' })],
    business,
    'en',
    new Date('2026-01-01T23:30:00Z'),
  )
  assert.match(context, /2025-12-04 through 2026-01-02/)
})

test('coach context rejects unsafe aggregated totals', () => {
  assert.throws(
    () => buildPrivateCoachContext(
      [
        transaction({ amountMinor: Number.MAX_SAFE_INTEGER }),
        transaction({ id: 'second', amountMinor: Number.MAX_SAFE_INTEGER }),
      ],
      business,
      'en',
      new Date('2026-03-15T12:00:00Z'),
    ),
    /safe integer range/,
  )
})

test('90-day analytics uses a business-local end date and exact comparison window', () => {
  const result = calculateAdvancedAnalytics(
    [],
    { ownerId: 'owner-a', businessId: 'business-a' },
    'MAD',
    '90-days',
    new Date('2026-01-01T23:30:00Z'),
    'Africa/Casablanca',
  )
  assert.deepEqual(result.currentWindow, { start: '2025-10-05', end: '2026-01-02' })
  assert.deepEqual(result.previousWindow, { start: '2025-07-07', end: '2025-10-04' })
})

test('advanced analytics isolates business, owner, currency, and date period', () => {
  const records = [
    transaction({ amountMinor: 20000 }),
    transaction({ id: 'expense', type: 'expense', amountMinor: 5000, transactionDate: '2026-03-05' }),
    transaction({ id: 'other-owner', ownerId: 'owner-b' }),
    transaction({ id: 'other-business', businessId: 'business-b' }),
    transaction({ id: 'other-currency', currency: 'EUR' }),
    transaction({ id: 'outside', transactionDate: '2026-01-01' }),
  ]
  const result = calculateAdvancedAnalytics(
    records,
    { ownerId: 'owner-a', businessId: 'business-a' },
    'MAD',
    '30-days',
    new Date('2026-03-30T12:00:00Z'),
    'Africa/Casablanca',
  )

  assert.equal(result.current.transactionCount, 2)
  assert.equal(result.current.incomeMinor, 20000)
  assert.equal(result.current.expenseMinor, 5000)
  assert.equal(result.current.netCashFlowMinor, 15000)
  assert.equal(result.previous?.transactionCount, 0)
})

test('daily analytics returns sorted activity and rejects unsafe daily totals', () => {
  const sorted = groupAnalyticsActivityByDay(
    [
      transaction({ id: 'later', transactionDate: '2026-03-04' }),
      transaction({ id: 'earlier', transactionDate: '2026-03-02' }),
    ],
    { ownerId: 'owner-a', businessId: 'business-a' },
    'MAD',
  )
  assert.deepEqual(sorted.map(({ date }) => date), ['2026-03-02', '2026-03-04'])
  assert.throws(
    () => groupAnalyticsActivityByDay(
      [
        transaction({ amountMinor: Number.MAX_SAFE_INTEGER }),
        transaction({ id: 'second', amountMinor: 1 }),
      ],
      { ownerId: 'owner-a', businessId: 'business-a' },
      'MAD',
    ),
    /safe integer range/,
  )
})

test('local reminders derive stable scoped budget, goal, and overdue payment alerts', () => {
  const remindersInput = {
    budgets: [{
      id: 'budget-a',
      ownerId: 'owner-a',
      businessId: 'business-a',
      name: 'Stock',
      category: 'all',
      currency: 'MAD',
      monthlyLimitMinor: 10000,
      alertThresholdPercent: 80,
      createdAt: 0,
      updatedAt: 0,
      schemaVersion: 1,
    }],
    goals: [{
      id: 'goal-a',
      ownerId: 'owner-a',
      businessId: 'business-a',
      name: 'Equipment',
      targetMinor: 2000,
      currency: 'MAD',
      dueDate: '2026-03-31',
      createdAt: 0,
      updatedAt: 0,
      schemaVersion: 1,
    }],
    contributions: [{
      id: 'contribution-a',
      ownerId: 'owner-a',
      businessId: 'business-a',
      goalId: 'goal-a',
      amountMinor: 1000,
      currency: 'MAD',
      contributionDate: '2026-03-01',
      createdAt: 0,
      schemaVersion: 1,
    }],
    obligations: [{
      id: 'obligation-a',
      ownerId: 'owner-a',
      businessId: 'business-a',
      direction: 'payable',
      counterparty: 'Supplier',
      description: 'Invoice',
      originalAmountMinor: 10000,
      currency: 'MAD',
      dueDate: '2026-03-30',
      createdAt: 0,
      updatedAt: 0,
      schemaVersion: 1,
    }],
    settlements: [{
      id: 'settlement-a',
      ownerId: 'owner-a',
      businessId: 'business-a',
      obligationId: 'obligation-a',
      amountMinor: 5000,
      currency: 'MAD',
      settlementDate: '2026-03-25',
      createdAt: 0,
      schemaVersion: 1,
    }],
    transactions: [transaction({ amountMinor: 8500, type: 'expense', transactionDate: '2026-03-31' })],
    dismissals: [],
  }
  const now = new Date('2026-03-30T23:30:00Z')
  const first = deriveLocalReminders(
    remindersInput,
    { ownerId: 'owner-a', businessId: 'business-a' },
    'Africa/Casablanca',
    now,
    'en',
  )
  const second = deriveLocalReminders(
    remindersInput,
    { ownerId: 'owner-a', businessId: 'business-a' },
    'Africa/Casablanca',
    now,
    'en',
  )
  assert.deepEqual(first.map(({ id }) => id), second.map(({ id }) => id))
  assert.equal(first.length, 3)
  assert.ok(first.some(({ id, severity }) => id.startsWith('budget:') && severity === 'info'))
  assert.ok(first.some(({ id }) => id.startsWith('goal:')))
  assert.ok(first.some(({ id, severity, message }) =>
    id.endsWith(':overdue') && severity === 'warning' && message.includes('Supplier'),
  ))

  const hiddenBudgetAlert = first.find(({ id }) => id.startsWith('budget:'))?.id
  assert.ok(hiddenBudgetAlert)
  const afterDismiss = deriveLocalReminders(
    {
      ...remindersInput,
      dismissals: [{
        id: 'dismissed-budget',
        ownerId: 'owner-a',
        businessId: 'business-a',
        notificationId: hiddenBudgetAlert,
        dismissedAt: 1,
        schemaVersion: 1,
      }],
    },
    { ownerId: 'owner-a', businessId: 'business-a' },
    'Africa/Casablanca',
    now,
    'en',
  )
  assert.equal(afterDismiss.length, 2)
  assert.throws(
    () => deriveLocalReminders(
      remindersInput,
      { ownerId: 'owner-a', businessId: 'business-a' },
      'Invalid/Timezone',
      now,
      'en',
    ),
    /valid business timezone/,
  )
})
