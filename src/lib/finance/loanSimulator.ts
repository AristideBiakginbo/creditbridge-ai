import type { Currency } from './currencies.ts'

const MAX_MINOR_UNITS = 10_000_000_000
const MAX_MONTHS = 600

export type UpfrontFeeMode = 'cash' | 'financed'

export interface LoanInput {
  principalMinor: number
  currency: Currency
  annualRatePercent: number
  termMonths: number
  upfrontFeeMinor: number
  upfrontFeeMode: UpfrontFeeMode
  recurringFeeMinor: number
}

export interface AmortizationEntry {
  paymentNumber: number
  openingBalanceMinor: number
  paymentMinor: number
  principalMinor: number
  interestMinor: number
  recurringFeeMinor: number
  closingBalanceMinor: number
}

export interface LoanResult {
  input: LoanInput
  scheduledPrincipalMinor: number
  monthlyPaymentMinor: number
  totalInterestMinor: number
  totalRepaymentMinor: number
  totalFeesMinor: number
  totalFinancingCostMinor: number
  schedule: AmortizationEntry[]
}

function assertSafeMinorUnits(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MINOR_UNITS) {
    throw new RangeError(`${field} must be a non-negative, safe monetary amount.`)
  }
}

function safeSum(values: number[], field: string): number {
  const result = values.reduce((total, value) => total + value, 0)
  if (!Number.isSafeInteger(result)) throw new RangeError(`${field} exceeds the safe monetary range.`)
  return result
}

export function currencyDecimalPlaces(currency: Currency): 0 | 2 {
  return currency === 'XAF' || currency === 'XOF' ? 0 : 2
}

export function calculateLoan(input: LoanInput): LoanResult {
  assertSafeMinorUnits(input.principalMinor, 'Principal')
  assertSafeMinorUnits(input.upfrontFeeMinor, 'Upfront fee')
  assertSafeMinorUnits(input.recurringFeeMinor, 'Recurring fee')
  if (input.principalMinor <= 0) throw new RangeError('Principal must be greater than zero.')
  if (
    !Number.isFinite(input.annualRatePercent)
    || input.annualRatePercent < 0
    || input.annualRatePercent > 1000
  ) {
    throw new RangeError('Annual nominal interest rate must be between 0 and 1,000%.')
  }
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > MAX_MONTHS) {
    throw new RangeError(`Repayment duration must be between 1 and ${MAX_MONTHS} months.`)
  }
  if (input.upfrontFeeMode !== 'cash' && input.upfrontFeeMode !== 'financed') {
    throw new RangeError('Choose whether the upfront fee is paid in cash or financed.')
  }

  const financedFeeMinor = input.upfrontFeeMode === 'financed' ? input.upfrontFeeMinor : 0
  const scheduledPrincipalMinor = input.principalMinor + financedFeeMinor
  assertSafeMinorUnits(scheduledPrincipalMinor, 'Financed principal')
  const monthlyRate = input.annualRatePercent / 1200
  const exactMonthlyPayment = monthlyRate === 0
    ? scheduledPrincipalMinor / input.termMonths
    : scheduledPrincipalMinor * monthlyRate
      / -Math.expm1(-input.termMonths * Math.log1p(monthlyRate))
  const regularPrincipalAndInterestMinor = Math.round(exactMonthlyPayment)
  if (!Number.isSafeInteger(regularPrincipalAndInterestMinor)) {
    throw new RangeError('The calculated monthly payment is outside the safe monetary range.')
  }

  let balance = scheduledPrincipalMinor
  const schedule: AmortizationEntry[] = []
  for (let index = 0; index < input.termMonths; index += 1) {
    const openingBalanceMinor = balance
    const interestMinor = Math.round(openingBalanceMinor * monthlyRate)
    const principalMinor = index === input.termMonths - 1
      ? openingBalanceMinor
      : Math.min(
          openingBalanceMinor,
          regularPrincipalAndInterestMinor - interestMinor,
        )
    if (principalMinor < 0 || !Number.isSafeInteger(principalMinor)) {
      throw new RangeError('The repayment schedule could not amortize the selected principal.')
    }

    balance -= principalMinor
    const paymentMinor = principalMinor + interestMinor + input.recurringFeeMinor
    if (!Number.isSafeInteger(paymentMinor)) {
      throw new RangeError('A scheduled payment exceeds the safe monetary range.')
    }
    schedule.push({
      paymentNumber: index + 1,
      openingBalanceMinor,
      paymentMinor,
      principalMinor,
      interestMinor,
      recurringFeeMinor: input.recurringFeeMinor,
      closingBalanceMinor: balance,
    })
  }

  const totalPrincipalPaid = safeSum(schedule.map(({ principalMinor }) => principalMinor), 'Principal paid')
  if (totalPrincipalPaid !== scheduledPrincipalMinor || balance !== 0) {
    throw new Error('The repayment schedule does not fully amortize the financed principal.')
  }
  const totalInterestMinor = safeSum(schedule.map(({ interestMinor }) => interestMinor), 'Total interest')
  const recurringFeesMinor = input.recurringFeeMinor * input.termMonths
  assertSafeMinorUnits(recurringFeesMinor, 'Total recurring fees')
  const totalFeesMinor = safeSum(
    [input.upfrontFeeMinor, recurringFeesMinor],
    'Total fees',
  )
  const totalMonthlyPaymentsMinor = safeSum(
    schedule.map(({ paymentMinor }) => paymentMinor),
    'Total repayment',
  )
  const totalRepaymentMinor = safeSum(
    [
      totalMonthlyPaymentsMinor,
      input.upfrontFeeMode === 'cash' ? input.upfrontFeeMinor : 0,
    ],
    'Total repayment',
  )
  const totalFinancingCostMinor = safeSum(
    [totalInterestMinor, totalFeesMinor],
    'Total financing cost',
  )

  return {
    input: { ...input },
    scheduledPrincipalMinor,
    monthlyPaymentMinor: schedule[0]?.paymentMinor ?? 0,
    totalInterestMinor,
    totalRepaymentMinor,
    totalFeesMinor,
    totalFinancingCostMinor,
    schedule,
  }
}

export function compareLoanScenariosByCurrency<T extends { input: LoanInput }>(
  scenarios: T[],
): Map<Currency, T[]> {
  const grouped = new Map<Currency, T[]>()
  for (const scenario of scenarios) {
    const group = grouped.get(scenario.input.currency) ?? []
    group.push(scenario)
    grouped.set(scenario.input.currency, group)
  }
  return grouped
}

export function loanScheduleToCsv(
  result: LoanResult,
  language: 'en' | 'fr',
): string {
  const decimalPlaces = currencyDecimalPlaces(result.input.currency)
  const toMajorUnits = (amountMinor: number) =>
    (amountMinor / (10 ** decimalPlaces)).toFixed(decimalPlaces)
  const rows = result.schedule.map((entry) => ({
    [language === 'fr' ? 'Échéance' : 'Payment']: entry.paymentNumber,
    [language === 'fr' ? 'Solde initial' : 'Opening balance']: toMajorUnits(entry.openingBalanceMinor),
    [language === 'fr' ? 'Paiement total' : 'Total payment']: toMajorUnits(entry.paymentMinor),
    [language === 'fr' ? 'Capital remboursé' : 'Principal repaid']: toMajorUnits(entry.principalMinor),
    [language === 'fr' ? 'Intérêts' : 'Interest']: toMajorUnits(entry.interestMinor),
    [language === 'fr' ? 'Frais récurrents' : 'Recurring fee']: toMajorUnits(entry.recurringFeeMinor),
    [language === 'fr' ? 'Solde restant' : 'Closing balance']: toMajorUnits(entry.closingBalanceMinor),
    Currency: result.input.currency,
  }))
  const header = Object.keys(rows[0] ?? {
    [language === 'fr' ? 'Échéance' : 'Payment']: 0,
    [language === 'fr' ? 'Solde initial' : 'Opening balance']: 0,
    [language === 'fr' ? 'Paiement total' : 'Total payment']: 0,
    [language === 'fr' ? 'Capital remboursé' : 'Principal repaid']: 0,
    [language === 'fr' ? 'Intérêts' : 'Interest']: 0,
    [language === 'fr' ? 'Frais récurrents' : 'Recurring fee']: 0,
    [language === 'fr' ? 'Solde restant' : 'Closing balance']: 0,
    Currency: '',
  })
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
  return `\uFEFF${[
    header.map(escape).join(','),
    ...rows.map((row) => header.map((field) => escape(row[field as keyof typeof row] ?? '')).join(',')),
  ].join('\r\n')}`
}
