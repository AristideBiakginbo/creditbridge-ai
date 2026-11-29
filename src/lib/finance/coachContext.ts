import type { LocalBusiness } from '../db/database.ts'
import type { LocalTransaction } from '../db/schema.ts'
import { getDateWindow } from './localTransactionAnalytics.ts'
import { getTransactionCategoryLabel } from './transactionCategories.ts'
import { isValidTimeZone } from '../time/timezone.ts'

type CoachContextRecord = Pick<
  LocalTransaction,
  'ownerId' | 'businessId' | 'type' | 'amountMinor' | 'currency' | 'category' | 'transactionDate'
>
type CoachContextBusiness = Pick<LocalBusiness, 'id' | 'ownerId' | 'timezone'>

function safeSum(values: number[]): number {
  const sum = values.reduce((total, value) => total + value, 0)
  if (!Number.isSafeInteger(sum)) {
    throw new RangeError('The selected summary total exceeds the safe integer range.')
  }
  return sum
}

function formatMoney(
  amountMinor: number,
  currency: LocalTransaction['currency'],
  language: 'en' | 'fr',
): string {
  const fractionDigits = currency === 'XAF' || currency === 'XOF' ? 0 : 2
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amountMinor / (10 ** fractionDigits))
}

export function buildPrivateCoachContext(
  transactions: CoachContextRecord[],
  business: CoachContextBusiness,
  language: 'en' | 'fr',
  now: Date,
): string {
  if (!isValidTimeZone(business.timezone)) {
    throw new RangeError('A valid business timezone is required for the local summary.')
  }
  const window = getDateWindow('30-days', now, business.timezone)
  if (!window) throw new Error('A 30-day summary window could not be created.')
  const scoped = transactions.filter((record) =>
    record.ownerId === business.ownerId
    && record.businessId === business.id
    && record.transactionDate >= window.start
    && record.transactionDate <= window.end,
  )
  const currencies = [...new Set(scoped.map(({ currency }) => currency))].sort()
  const french = language === 'fr'
  const lines = [
    french
      ? `Période : ${window?.start ?? '—'} à ${window?.end ?? '—'} (30 jours selon le fuseau professionnel ${business.timezone}).`
      : `Period: ${window?.start ?? '—'} through ${window?.end ?? '—'} (30 days in business timezone ${business.timezone}).`,
    french
      ? 'Les montants sont des registres sélectionnés, pas un solde bancaire ni un bénéfice comptable.'
      : 'Amounts are selected recorded activity, not a bank balance or accounting profit.',
  ]
  if (currencies.length === 0) {
    lines.push(french
      ? 'Aucune transaction enregistrée dans cette période. Cela ne prouve pas une absence d’activité.'
      : 'No transactions are recorded in this period. This does not establish that there was no business activity.')
    return lines.join('\n')
  }

  for (const currency of currencies) {
    const records = scoped.filter((record) => record.currency === currency)
    const income = records.filter(({ type }) => type === 'income')
    const expenses = records.filter(({ type }) => type === 'expense')
    const incomeMinor = safeSum(income.map(({ amountMinor }) => amountMinor))
    const expenseMinor = safeSum(expenses.map(({ amountMinor }) => amountMinor))
    const categoryTotals = new Map<string, number>()
    for (const record of expenses) {
      const total = (categoryTotals.get(record.category) ?? 0) + record.amountMinor
      if (!Number.isSafeInteger(total)) {
        throw new RangeError('A category summary exceeds the safe integer range.')
      }
      categoryTotals.set(record.category, total)
    }
    const largestCategory = [...categoryTotals]
      .sort((left, right) => right[1] - left[1])[0]
    lines.push(
      `${currency}: ${french ? 'revenus enregistrés' : 'recorded income'} ${formatMoney(incomeMinor, currency, language)} (${income.length}); `
      + `${french ? 'dépenses enregistrées' : 'recorded expenses'} ${formatMoney(expenseMinor, currency, language)} (${expenses.length}); `
      + `${french ? 'flux net enregistré' : 'recorded net cash flow'} ${formatMoney(incomeMinor - expenseMinor, currency, language)}; `
      + `${french ? 'transactions' : 'transactions'} ${records.length}.`,
    )
    lines.push(largestCategory
      ? (french
          ? `Catégorie de dépenses la plus élevée : ${getTransactionCategoryLabel(largestCategory[0], language)} — ${formatMoney(largestCategory[1], currency, language)}.`
          : `Largest recorded expense category: ${getTransactionCategoryLabel(largestCategory[0], language)} — ${formatMoney(largestCategory[1], currency, language)}.`)
      : (french ? 'Aucune dépense enregistrée.' : 'No expenses recorded.'))
  }
  const uncategorizedCount = scoped.filter(({ category }) =>
    category === 'other_expense' || category === 'other_income',
  ).length
  lines.push(french
    ? `Transactions classées dans « autre » : ${uncategorizedCount}. Les jours sans écriture ne sont pas interprétés comme une activité nulle.`
    : `Transactions classified as “other”: ${uncategorizedCount}. Days without entries are not interpreted as zero activity.`)
  return lines.join('\n')
}
