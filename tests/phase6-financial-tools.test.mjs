import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateDocumentationReadiness,
  calculatePassportMetrics,
  getPassportDateWindow,
  selectPassportTransactions,
} from '../src/lib/finance/financialPassport.ts'
import {
  calculateLoan,
  compareLoanScenariosByCurrency,
  loanScheduleToCsv,
} from '../src/lib/finance/loanSimulator.ts'

const business = {
  id: 'business-a',
  ownerId: 'owner-a',
  name: 'Kora Goods',
  sector: 'Retail',
  businessType: 'Sole proprietor',
  country: 'Morocco',
  currency: 'MAD',
  timezone: 'Africa/Casablanca',
}

function record(overrides = {}) {
  return {
    id: 'record-1',
    ownerId: 'owner-a',
    businessId: 'business-a',
    type: 'income',
    amountMinor: 10000,
    currency: 'MAD',
    category: 'sales',
    description: 'Market sales',
    transactionDate: '2026-01-02',
    ...overrides,
  }
}

function loan(overrides = {}) {
  return {
    principalMinor: 100000,
    currency: 'MAD',
    annualRatePercent: 0,
    termMonths: 4,
    upfrontFeeMinor: 0,
    upfrontFeeMode: 'cash',
    recurringFeeMinor: 0,
    ...overrides,
  }
}

test('passport date windows use the business timezone around midnight', () => {
  assert.deepEqual(
    getPassportDateWindow('current-month', new Date('2026-01-01T23:30:00Z'), 'Africa/Casablanca'),
    { start: '2026-01-01', end: '2026-01-02' },
  )
})

test('passport selection isolates owner, business, currency, and period', () => {
  const records = [
    record(),
    record({ id: 'other-owner', ownerId: 'owner-b' }),
    record({ id: 'other-business', businessId: 'business-b' }),
    record({ id: 'other-currency', currency: 'EUR' }),
    record({ id: 'outside-period', transactionDate: '2025-12-31' }),
  ]
  const selected = selectPassportTransactions(
    records,
    { ownerId: 'owner-a', businessId: 'business-a' },
    'MAD',
    { start: '2026-01-01', end: '2026-01-31' },
  )
  assert.deepEqual(selected.map(({ id }) => id), ['record-1'])
})

test('passport metrics are explicit for empty and populated records', () => {
  const empty = calculatePassportMetrics([])
  assert.equal(empty.transactionCount, 0)
  assert.equal(empty.averageRecordedIncomeMinor, null)
  assert.equal(empty.expenseToIncomeRatio, null)
  assert.equal(empty.netCashFlowMargin, null)

  const metrics = calculatePassportMetrics([
    record({ amountMinor: 20000 }),
    record({ id: 'expense', type: 'expense', amountMinor: 5000, category: 'supplies' }),
  ])
  assert.equal(metrics.incomeMinor, 20000)
  assert.equal(metrics.expenseMinor, 5000)
  assert.equal(metrics.netCashFlowMinor, 15000)
  assert.equal(metrics.expenseToIncomeRatio, 0.25)
  assert.equal(metrics.netCashFlowMargin, 0.75)
  assert.equal(metrics.daysWithRecords, 1)
  assert.equal(metrics.monthsWithRecords, 1)
})

test('documentation readiness distinguishes local records from user declarations', () => {
  const readiness = calculateDocumentationReadiness(
    business,
    [record()],
    { salesInvoices: true, receipts: false, businessRegistration: true },
  )
  assert.equal(readiness.total, 10)
  assert.equal(readiness.checks.find(({ id }) => id === 'sales-invoices')?.source, 'user-reported')
  assert.equal(readiness.checks.find(({ id }) => id === 'sales-invoices')?.complete, true)
  assert.equal(readiness.checks.find(({ id }) => id === 'receipts')?.complete, false)
  assert.equal(readiness.checks.find(({ id }) => id === 'profile')?.complete, true)
})

test('zero-rate loan amortizes exactly and CSV exports major currency units', () => {
  const result = calculateLoan(loan({ principalMinor: 10000 }))
  assert.equal(result.schedule.length, 4)
  assert.ok(result.schedule.every(({ paymentMinor }) => paymentMinor === 2500))
  assert.equal(result.schedule.at(-1)?.closingBalanceMinor, 0)
  const csv = loanScheduleToCsv(result, 'en')
  assert.match(csv, /"25\.00"/)
  assert.doesNotMatch(csv, /"2500"/)
})

test('loan amortization accounts for cash and financed fees without losing principal', () => {
  const cashFee = calculateLoan(loan({
    principalMinor: 100000,
    upfrontFeeMinor: 1000,
    recurringFeeMinor: 200,
  }))
  assert.equal(cashFee.monthlyPaymentMinor, 25200)
  assert.equal(cashFee.totalRepaymentMinor, 101800)
  assert.equal(cashFee.totalFeesMinor, 1800)

  const financedFee = calculateLoan(loan({
    principalMinor: 100000,
    upfrontFeeMinor: 1000,
    upfrontFeeMode: 'financed',
    recurringFeeMinor: 200,
  }))
  assert.equal(financedFee.scheduledPrincipalMinor, 101000)
  assert.equal(financedFee.totalRepaymentMinor, 101800)
  assert.equal(
    financedFee.schedule.reduce((sum, item) => sum + item.principalMinor, 0),
    101000,
  )
  assert.equal(financedFee.schedule.at(-1)?.closingBalanceMinor, 0)
})

test('loan validation rejects invalid limits and scenarios remain grouped by currency', () => {
  assert.throws(() => calculateLoan(loan({ termMonths: 0 })), /duration/)
  assert.throws(() => calculateLoan(loan({ annualRatePercent: -1 })), /interest rate/)
  assert.throws(() => calculateLoan(loan({ principalMinor: Number.MAX_SAFE_INTEGER })), /safe monetary/)

  const mad = calculateLoan(loan())
  const eur = calculateLoan(loan({ currency: 'EUR' }))
  const grouped = compareLoanScenariosByCurrency([mad, eur])
  assert.deepEqual([...grouped.keys()], ['MAD', 'EUR'])
})

test('zero-decimal currencies remain integer-valued in CSV', () => {
  const result = calculateLoan(loan({
    principalMinor: 100,
    currency: 'XOF',
    termMonths: 2,
  }))
  const csv = loanScheduleToCsv(result, 'fr')
  assert.match(csv, /"50"/)
  assert.doesNotMatch(csv, /"50\.00"/)
})
