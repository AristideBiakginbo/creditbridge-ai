import type {
  LocalBudget,
  LocalNotificationDismissal,
  LocalObligation,
  LocalSavingsContribution,
  LocalSavingsGoal,
  LocalSettlement,
} from '../db/financeSchema.ts'
import type { LocalTransaction } from '../db/schema.ts'
import { getDateWindow } from './localTransactionAnalytics.ts'
import { formatDateOnly, isValidTimeZone } from '../time/timezone.ts'
import type { Currency } from './currencies.ts'

export interface LocalReminder {
  id: string
  title: string
  message: string
  severity: 'info' | 'warning'
}

function safeSum(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0)
  if (!Number.isSafeInteger(total)) {
    throw new RangeError('The selected reminder total exceeds the safe integer range.')
  }
  return total
}

function money(amountMinor: number, currency: Currency, language: 'en' | 'fr'): string {
  const digits = currency === 'XAF' || currency === 'XOF' ? 0 : 2
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / (10 ** digits))
}

export function deriveLocalReminders(
  input: {
    budgets: LocalBudget[]
    goals: LocalSavingsGoal[]
    contributions: LocalSavingsContribution[]
    obligations: LocalObligation[]
    settlements: LocalSettlement[]
    transactions: LocalTransaction[]
    dismissals: LocalNotificationDismissal[]
  },
  scope: { ownerId: string; businessId: string },
  timezone: string,
  now: Date,
  language: 'en' | 'fr',
): LocalReminder[] {
  if (!isValidTimeZone(timezone)) {
    throw new RangeError('A valid business timezone is required for local reminders.')
  }
  const today = formatDateOnly(now, timezone)
  const monthWindow = getDateWindow('current-month', now, timezone)
  if (!monthWindow) throw new Error('The local budget period could not be calculated.')
  const scoped = <T extends { ownerId: string; businessId: string }>(items: T[]) =>
    items.filter((item) => item.ownerId === scope.ownerId && item.businessId === scope.businessId)
  const dismissed = new Set(scoped(input.dismissals).map(({ notificationId }) => notificationId))
  const reminders: LocalReminder[] = []

  for (const budget of scoped(input.budgets)) {
    const spentMinor = safeSum(scoped(input.transactions)
      .filter((record) =>
        record.type === 'expense'
        && record.currency === budget.currency
        && (budget.category === 'all' || record.category === budget.category)
        && record.transactionDate >= monthWindow.start
        && record.transactionDate <= monthWindow.end,
      )
      .map(({ amountMinor }) => amountMinor))
    const percent = spentMinor / budget.monthlyLimitMinor * 100
    const level = percent >= 100 ? 'exceeded' : percent >= budget.alertThresholdPercent ? 'threshold' : ''
    const id = `budget:${budget.id}:${monthWindow.start}:${level}`
    if (!level || dismissed.has(id)) continue
    reminders.push({
      id,
      title: language === 'fr'
        ? level === 'exceeded' ? 'Budget mensuel dépassé' : 'Seuil de budget atteint'
        : level === 'exceeded' ? 'Monthly budget exceeded' : 'Budget threshold reached',
      message: language === 'fr'
        ? `${budget.name} : ${money(spentMinor, budget.currency, language)} enregistrés sur ${money(budget.monthlyLimitMinor, budget.currency, language)}.`
        : `${budget.name}: ${money(spentMinor, budget.currency, language)} recorded against ${money(budget.monthlyLimitMinor, budget.currency, language)}.`,
      severity: level === 'exceeded' ? 'warning' : 'info',
    })
  }

  for (const goal of scoped(input.goals)) {
    if (!goal.dueDate || goal.dueDate > today) continue
    const savedMinor = safeSum(scoped(input.contributions)
      .filter((contribution) => contribution.goalId === goal.id && contribution.currency === goal.currency)
      .map(({ amountMinor }) => amountMinor))
    if (savedMinor >= goal.targetMinor) continue
    const id = `goal:${goal.id}:due`
    if (dismissed.has(id)) continue
    reminders.push({
      id,
      title: language === 'fr' ? 'Objectif d’épargne à revoir' : 'Savings goal needs review',
      message: language === 'fr'
        ? `${goal.name} : ${money(savedMinor, goal.currency, language)} enregistrés sur ${money(goal.targetMinor, goal.currency, language)}.`
        : `${goal.name}: ${money(savedMinor, goal.currency, language)} recorded toward ${money(goal.targetMinor, goal.currency, language)}.`,
      severity: 'info',
    })
  }

  const settlements = scoped(input.settlements)
  for (const obligation of scoped(input.obligations)) {
    const settledMinor = safeSum(settlements
      .filter((settlement) => settlement.obligationId === obligation.id && settlement.currency === obligation.currency)
      .map(({ amountMinor }) => amountMinor))
    const outstandingMinor = obligation.originalAmountMinor - settledMinor
    if (outstandingMinor <= 0 || obligation.dueDate > today) continue
    const overdue = obligation.dueDate < today
    const id = `obligation:${obligation.id}:${overdue ? 'overdue' : 'due'}`
    if (dismissed.has(id)) continue
    const received = obligation.direction === 'receivable'
    reminders.push({
      id,
      title: language === 'fr'
        ? overdue ? 'Échéance dépassée' : 'Échéance aujourd’hui'
        : overdue ? 'Payment overdue' : 'Payment due today',
      message: language === 'fr'
        ? `${received ? 'À recevoir' : 'À payer'} · ${obligation.counterparty} : ${money(outstandingMinor, obligation.currency, language)}.`
        : `${received ? 'Receivable' : 'Payable'} · ${obligation.counterparty}: ${money(outstandingMinor, obligation.currency, language)}.`,
      severity: overdue ? 'warning' : 'info',
    })
  }

  return reminders
}
