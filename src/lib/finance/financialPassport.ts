import type { Currency } from './currencies.ts'
import type { DateWindow } from './localTransactionAnalytics.ts'
import { formatDateOnly, isValidTimeZone } from '../time/timezone.ts'

export type PassportPeriod =
  | '30-days'
  | '90-days'
  | 'current-month'
  | 'previous-month'
  | 'all'
  | 'custom'

export interface PassportRecord {
  id: string
  ownerId: string
  businessId: string
  type: 'income' | 'expense'
  amountMinor: number
  currency: Currency
  category: string
  description: string
  transactionDate: string
}

export interface PassportMetrics {
  incomeMinor: number
  expenseMinor: number
  netCashFlowMinor: number
  transactionCount: number
  incomeTransactionCount: number
  expenseTransactionCount: number
  averageRecordedIncomeMinor: number | null
  averageRecordedExpenseMinor: number | null
  expenseToIncomeRatio: number | null
  netCashFlowMargin: number | null
  daysWithRecords: number
  earliestTransactionDate: string | null
  latestTransactionDate: string | null
  monthsWithRecords: number
  categories: Array<{
    type: 'income' | 'expense'
    category: string
    amountMinor: number
  }>
  monthlyCashFlow: Array<{
    month: string
    incomeMinor: number
    expenseMinor: number
    netCashFlowMinor: number
  }>
}

export interface PassportBusiness {
  id: string
  ownerId: string
  name: string
  sector: string
  businessType: string
  country: string
  currency: Currency
  timezone: string
  financialGoals?: string[]
}

export interface SupportingDocumentDeclarations {
  salesInvoices: boolean
  receipts: boolean
  businessRegistration: boolean
}

export interface ReadinessCheck {
  id: string
  complete: boolean
  source: 'local-records' | 'user-reported'
  recommendation: string
}

function safeSum(values: number[]): number {
  const result = values.reduce((total, value) => total + value, 0)
  if (!Number.isSafeInteger(result)) {
    throw new RangeError('The selected report total exceeds the safe integer range.')
  }
  return result
}

function dateFromKey(value: string): Date {
  if (!isValidDateKey(value)) throw new RangeError('Enter a valid calendar date.')
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function shiftDateKey(value: string, days: number): string {
  const date = dateFromKey(value)
  date.setUTCDate(date.getUTCDate() + days)
  return formatDateOnly(date, 'UTC')
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function getPassportDateWindow(
  period: PassportPeriod,
  now: Date,
  timeZone: string,
  customRange?: DateWindow,
): DateWindow | undefined {
  if (period === 'all') return undefined
  if (period === 'custom') {
    if (
      !customRange
      || !isValidDateKey(customRange.start)
      || !isValidDateKey(customRange.end)
      || customRange.start > customRange.end
    ) {
      throw new RangeError('Choose a valid custom date range.')
    }
    return { ...customRange }
  }

  const today = formatDateOnly(now, timeZone)
  if (period === 'current-month') {
    return { start: `${today.slice(0, 7)}-01`, end: today }
  }
  if (period === 'previous-month') {
    const firstOfCurrentMonth = dateFromKey(`${today.slice(0, 7)}-01`)
    firstOfCurrentMonth.setUTCDate(0)
    const end = formatDateOnly(firstOfCurrentMonth, 'UTC')
    return { start: `${end.slice(0, 7)}-01`, end }
  }
  return {
    start: shiftDateKey(today, period === '30-days' ? -29 : -89),
    end: today,
  }
}

export function selectPassportTransactions(
  transactions: PassportRecord[],
  scope: { ownerId: string; businessId: string },
  currency: Currency,
  window?: DateWindow,
): PassportRecord[] {
  return transactions.filter((item) =>
    item.ownerId === scope.ownerId
    && item.businessId === scope.businessId
    && item.currency === currency
    && (!window || (
      item.transactionDate >= window.start
      && item.transactionDate <= window.end
    )),
  )
}

export function calculatePassportMetrics(
  transactions: PassportRecord[],
): PassportMetrics {
  const incomes = transactions.filter((item) => item.type === 'income')
  const expenses = transactions.filter((item) => item.type === 'expense')
  const incomeMinor = safeSum(incomes.map(({ amountMinor }) => amountMinor))
  const expenseMinor = safeSum(expenses.map(({ amountMinor }) => amountMinor))
  const dates = [...new Set(transactions.map(({ transactionDate }) => transactionDate))].sort()
  const categoryTotals = new Map<string, number>()
  const monthlyTotals = new Map<string, { incomeMinor: number; expenseMinor: number }>()

  for (const transaction of transactions) {
    const categoryKey = `${transaction.type}\u0000${transaction.category}`
    const categoryTotal = (categoryTotals.get(categoryKey) ?? 0) + transaction.amountMinor
    if (!Number.isSafeInteger(categoryTotal)) {
      throw new RangeError('The selected category total exceeds the safe integer range.')
    }
    categoryTotals.set(
      categoryKey,
      categoryTotal,
    )
    const monthKey = transaction.transactionDate.slice(0, 7)
    const month = monthlyTotals.get(monthKey) ?? { incomeMinor: 0, expenseMinor: 0 }
    if (transaction.type === 'income') month.incomeMinor += transaction.amountMinor
    else month.expenseMinor += transaction.amountMinor
    if (!Number.isSafeInteger(month.incomeMinor) || !Number.isSafeInteger(month.expenseMinor)) {
      throw new RangeError('The selected monthly total exceeds the safe integer range.')
    }
    monthlyTotals.set(monthKey, month)
  }

  const categories = [...categoryTotals]
    .map(([key, amountMinor]) => {
      const [type, category] = key.split('\u0000')
      return {
        type: type as 'income' | 'expense',
        category: category ?? '',
        amountMinor,
      }
    })
    .sort((left, right) => right.amountMinor - left.amountMinor)
  const monthlyCashFlow = [...monthlyTotals]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, totals]) => {
      const netCashFlowMinor = totals.incomeMinor - totals.expenseMinor
      if (!Number.isSafeInteger(netCashFlowMinor)) {
        throw new RangeError('The selected monthly net total exceeds the safe integer range.')
      }
      return { month, ...totals, netCashFlowMinor }
    })
  const netCashFlowMinor = incomeMinor - expenseMinor
  if (!Number.isSafeInteger(netCashFlowMinor)) {
    throw new RangeError('The selected net total exceeds the safe integer range.')
  }

  return {
    incomeMinor,
    expenseMinor,
    netCashFlowMinor,
    transactionCount: transactions.length,
    incomeTransactionCount: incomes.length,
    expenseTransactionCount: expenses.length,
    averageRecordedIncomeMinor: incomes.length
      ? Math.round(incomeMinor / incomes.length)
      : null,
    averageRecordedExpenseMinor: expenses.length
      ? Math.round(expenseMinor / expenses.length)
      : null,
    expenseToIncomeRatio: incomeMinor > 0 ? expenseMinor / incomeMinor : null,
    netCashFlowMargin: incomeMinor > 0
      ? (incomeMinor - expenseMinor) / incomeMinor
      : null,
    daysWithRecords: dates.length,
    earliestTransactionDate: dates[0] ?? null,
    latestTransactionDate: dates.at(-1) ?? null,
    monthsWithRecords: monthlyCashFlow.length,
    categories,
    monthlyCashFlow,
  }
}

export function calculateDocumentationReadiness(
  business: PassportBusiness | null,
  transactions: PassportRecord[],
  declarations: SupportingDocumentDeclarations,
): { completed: number; total: number; percent: number; checks: ReadinessCheck[] } {
  const completeProfile = Boolean(
    business?.name.trim()
    && business.sector.trim()
    && business.businessType.trim()
    && business.country.trim()
    && business.currency
    && isValidTimeZone(business.timezone),
  )
  const hasIncome = transactions.some(({ type }) => type === 'income')
  const hasExpenses = transactions.some(({ type }) => type === 'expense')
  const categoriesComplete = transactions.length > 0 && transactions.every(({ category }) =>
    category.trim().length > 0
    && !['uncategorized', 'non classé', 'non classe'].includes(category.trim().toLocaleLowerCase()),
  )
  const requiredFieldsComplete = transactions.length > 0 && transactions.every((item) =>
    item.description.trim().length >= 2
    && item.category.trim().length >= 2
    && isValidDateKey(item.transactionDate)
    && Number.isSafeInteger(item.amountMinor)
    && item.amountMinor > 0,
  )
  const recordedMonths = new Set(
    transactions.map(({ transactionDate }) => transactionDate.slice(0, 7)),
  ).size
  const checks: ReadinessCheck[] = [
    { id: 'profile', complete: completeProfile, source: 'local-records', recommendation: 'profile' },
    { id: 'income', complete: hasIncome, source: 'local-records', recommendation: 'income' },
    { id: 'expenses', complete: hasExpenses, source: 'local-records', recommendation: 'expenses' },
    { id: 'categories', complete: categoriesComplete, source: 'local-records', recommendation: 'categories' },
    { id: 'required-fields', complete: requiredFieldsComplete, source: 'local-records', recommendation: 'required-fields' },
    { id: 'history', complete: recordedMonths >= 3, source: 'local-records', recommendation: 'history' },
    { id: 'sales-invoices', complete: declarations.salesInvoices, source: 'user-reported', recommendation: 'sales-invoices' },
    { id: 'receipts', complete: declarations.receipts, source: 'user-reported', recommendation: 'receipts' },
    { id: 'business-registration', complete: declarations.businessRegistration, source: 'user-reported', recommendation: 'business-registration' },
    { id: 'passport-export', complete: Boolean(business), source: 'local-records', recommendation: 'passport-export' },
  ]
  const completed = checks.filter(({ complete }) => complete).length
  return {
    completed,
    total: checks.length,
    percent: Math.round((completed / checks.length) * 100),
    checks,
  }
}

export interface RecordedCashFlowContext {
  periodStart: string
  periodEnd: string
  expectedMonths: number
  recordedMonths: number
  netCashFlowMinor: number
  averageRecordedMonthMinor: number | null
}

export function calculateRecordedCashFlowContext(
  transactions: PassportRecord[],
  currency: Currency,
  now: Date,
  timeZone: string,
  months = 3,
): RecordedCashFlowContext {
  if (!Number.isInteger(months) || months < 1 || months > 24) {
    throw new RangeError('Choose between 1 and 24 historical months.')
  }
  const currentDate = formatDateOnly(now, timeZone)
  const currentMonth = dateFromKey(`${currentDate.slice(0, 7)}-01`)
  const periodEndDate = new Date(currentMonth)
  periodEndDate.setUTCDate(0)
  const periodStartDate = new Date(periodEndDate)
  periodStartDate.setUTCDate(1)
  periodStartDate.setUTCMonth(periodStartDate.getUTCMonth() - months + 1)
  const periodStart = formatDateOnly(periodStartDate, 'UTC')
  const periodEnd = formatDateOnly(periodEndDate, 'UTC')
  const selected = transactions.filter((item) =>
    item.currency === currency
    && item.transactionDate >= periodStart
    && item.transactionDate <= periodEnd,
  )
  const byMonth = new Map<string, number>()
  for (const item of selected) {
    const monthKey = item.transactionDate.slice(0, 7)
    const netChange = item.type === 'income' ? item.amountMinor : -item.amountMinor
    byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + netChange)
  }
  const netCashFlowMinor = safeSum([...byMonth.values()])
  return {
    periodStart,
    periodEnd,
    expectedMonths: months,
    recordedMonths: byMonth.size,
    netCashFlowMinor,
    averageRecordedMonthMinor: byMonth.size
      ? Math.round(netCashFlowMinor / byMonth.size)
      : null,
  }
}
