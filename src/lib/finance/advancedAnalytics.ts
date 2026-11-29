import type { Currency } from './currencies.ts'
import type { LocalTransaction } from '../db/schema.ts'
import {
  getDateWindow,
  getPreviousDateWindow,
  type DateWindow,
} from './localTransactionAnalytics.ts'
import {
  calculatePassportMetrics,
  selectPassportTransactions,
  type PassportMetrics,
  type PassportRecord,
} from './financialPassport.ts'
import { formatDateOnly } from '../time/timezone.ts'

export type AnalyticsPeriod = '7-days' | '30-days' | '90-days' | 'current-month' | 'all'

export interface AnalyticsComparison {
  current: PassportMetrics
  previous: PassportMetrics | null
  currentWindow?: DateWindow
  previousWindow?: DateWindow
}

export interface DailyActivity {
  date: string
  transactionCount: number
  incomeMinor: number
  expenseMinor: number
  netCashFlowMinor: number
}

function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function previousEquivalentWindow(window: DateWindow): DateWindow {
  const length = Math.round(
    (Date.parse(`${window.end}T00:00:00.000Z`) - Date.parse(`${window.start}T00:00:00.000Z`))
    / 86_400_000,
  ) + 1
  const end = shiftDate(window.start, -1)
  return { start: shiftDate(end, -(length - 1)), end }
}

type AnalyticsRecord = Pick<
  LocalTransaction,
  'id' | 'ownerId' | 'businessId' | 'type' | 'amountMinor' | 'currency' | 'category' | 'description' | 'transactionDate'
>

function toPassportRecords(transactions: AnalyticsRecord[]): PassportRecord[] {
  return transactions.map((item) => ({
    id: item.id,
    ownerId: item.ownerId,
    businessId: item.businessId,
    type: item.type,
    amountMinor: item.amountMinor,
    currency: item.currency,
    category: item.category,
    description: item.description,
    transactionDate: item.transactionDate,
  }))
}

function dateWindows(
  period: AnalyticsPeriod,
  now: Date,
  timeZone: string,
): { current?: DateWindow; previous?: DateWindow } {
  if (period === 'all') return {}
  if (period === '90-days') {
    const today = formatDateOnly(now, timeZone)
    const current = {
      start: shiftDate(today, -89),
      end: today,
    }
    return { current, previous: previousEquivalentWindow(current) }
  }
  const current = getDateWindow(period, now, timeZone)
  const previous = period === 'current-month'
    ? getPreviousDateWindow(period, now, timeZone)
    : period === '7-days' || period === '30-days'
      ? getPreviousDateWindow(period, now, timeZone)
      : undefined
  return { current, previous }
}

export function calculateAdvancedAnalytics(
  transactions: AnalyticsRecord[],
  scope: { ownerId: string; businessId: string },
  currency: Currency,
  period: AnalyticsPeriod,
  now: Date,
  timeZone: string,
): AnalyticsComparison {
  const records = toPassportRecords(transactions)
  const windows = dateWindows(period, now, timeZone)
  const currentRecords = selectPassportTransactions(records, scope, currency, windows.current)
  const previousRecords = windows.previous
    ? selectPassportTransactions(records, scope, currency, windows.previous)
    : undefined
  return {
    current: calculatePassportMetrics(currentRecords),
    previous: previousRecords ? calculatePassportMetrics(previousRecords) : null,
    ...(windows.current ? { currentWindow: windows.current } : {}),
    ...(windows.previous ? { previousWindow: windows.previous } : {}),
  }
}

export function groupAnalyticsActivityByDay(
  transactions: AnalyticsRecord[],
  scope: { ownerId: string; businessId: string },
  currency: Currency,
  window?: DateWindow,
): DailyActivity[] {
  const selected = selectPassportTransactions(
    toPassportRecords(transactions),
    scope,
    currency,
    window,
  )
  const days = new Map<string, DailyActivity>()
  for (const item of selected) {
    const row = days.get(item.transactionDate) ?? {
      date: item.transactionDate,
      transactionCount: 0,
      incomeMinor: 0,
      expenseMinor: 0,
      netCashFlowMinor: 0,
    }
    row.transactionCount += 1
    if (item.type === 'income') {
      row.incomeMinor += item.amountMinor
      row.netCashFlowMinor += item.amountMinor
    } else {
      row.expenseMinor += item.amountMinor
      row.netCashFlowMinor -= item.amountMinor
    }
    if (
      !Number.isSafeInteger(row.incomeMinor)
      || !Number.isSafeInteger(row.expenseMinor)
      || !Number.isSafeInteger(row.netCashFlowMinor)
    ) {
      throw new RangeError('The selected daily totals exceed the safe integer range.')
    }
    days.set(item.transactionDate, row)
  }
  return [...days.values()].sort((left, right) => left.date.localeCompare(right.date))
}
