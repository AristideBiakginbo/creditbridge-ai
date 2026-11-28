import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { selectClasses } from '../../components/ui/fields'
import { useLanguage } from '../../app/providers/useLanguage'
import { currencies, type Currency } from '../../lib/finance/currencies'
import {
  calculateRecordedCashFlowContext,
  type PassportBusiness,
  type PassportRecord,
} from '../../lib/finance/financialPassport'
import {
  calculateLoan,
  compareLoanScenariosByCurrency,
  currencyDecimalPlaces,
  loanScheduleToCsv,
  type LoanInput,
  type LoanResult,
} from '../../lib/finance/loanSimulator'
import { amountToMinor } from '../../lib/db/transactionRepository'
import { isValidTimeZone } from '../../lib/time/timezone'
import { financialToolsCopy } from './copy'

interface LoanSimulatorWorkspaceProps {
  business: PassportBusiness | null
  transactions: PassportRecord[]
  loading: boolean
  demo: boolean
}

interface FormValues {
  principal: string
  annualRate: string
  termMonths: string
  upfrontFee: string
  upfrontFeeMode: LoanInput['upfrontFeeMode']
  recurringFee: string
}

function formatMoney(
  amountMinor: number,
  currency: Currency,
  language: 'en' | 'fr',
): string {
  const fractionDigits = currencyDecimalPlaces(currency)
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amountMinor / (10 ** fractionDigits))
}

function parseMoney(value: string, currency: Currency, optional = false): number {
  if (!value.trim() && optional) return 0
  const amount = Number(value)
  if (optional && amount === 0) return 0
  if (!Number.isFinite(amount) || amount < 0 || (!optional && amount === 0)) {
    throw new RangeError('Enter a valid monetary amount.')
  }
  return amountToMinor(amount, currency)
}

function makeLoanInput(values: FormValues, currency: Currency): LoanInput {
  if (!values.annualRate.trim() || !values.termMonths.trim()) {
    throw new RangeError('Rate and duration are required.')
  }
  const annualRatePercent = Number(values.annualRate)
  const termMonths = Number(values.termMonths)
  return {
    principalMinor: parseMoney(values.principal, currency),
    currency,
    annualRatePercent,
    termMonths,
    upfrontFeeMinor: parseMoney(values.upfrontFee, currency, true),
    upfrontFeeMode: values.upfrontFeeMode,
    recurringFeeMinor: parseMoney(values.recurringFee, currency, true),
  }
}

function saveCsv(result: LoanResult, language: 'en' | 'fr') {
  const csv = loanScheduleToCsv(result, language)
  const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = `CreditBridge_Loan_Schedule_${result.input.currency}_${result.input.termMonths}m.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
}

export function LoanSimulatorWorkspace({
  business,
  transactions,
  loading,
  demo,
}: LoanSimulatorWorkspaceProps) {
  const { language } = useLanguage()
  const french = language === 'fr'
  const text = financialToolsCopy[language]
  const [currencyOverride, setCurrencyOverride] = useState<Currency | null>(null)
  const currency = currencyOverride ?? business?.currency ?? 'MAD'
  const [form, setForm] = useState<FormValues>({
    principal: '10000',
    annualRate: '12',
    termMonths: '12',
    upfrontFee: '0',
    upfrontFeeMode: 'cash',
    recurringFee: '0',
  })
  const [scenarios, setScenarios] = useState<Array<{ id: number; label: string; result: LoanResult }>>([])
  const scenarioCounter = useRef(0)
  const [downloadMessage, setDownloadMessage] = useState('')
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 0)
    return () => window.clearTimeout(timer)
  }, [])
  const simulation = useMemo(() => {
    try {
      return { result: calculateLoan(makeLoanInput(form, currency)), error: '' }
    } catch {
      return { result: null, error: text.validationError }
    }
  }, [currency, form, text.validationError])
  const result = simulation.result
  const cashFlow = useMemo(() => {
    if (!business || !isValidTimeZone(business.timezone) || !now) return null
    try {
      return calculateRecordedCashFlowContext(
        transactions,
        currency,
        now,
        business.timezone,
        3,
      )
    } catch {
      return null
    }
  }, [business, currency, now, transactions])
  const groupedScenarios = compareLoanScenariosByCurrency(scenarios.map(({ result: saved }) => saved))
  const cashFlowRatio = cashFlow?.averageRecordedMonthMinor && cashFlow.averageRecordedMonthMinor > 0 && result
    ? (result.monthlyPaymentMinor / cashFlow.averageRecordedMonthMinor) * 100
    : null
  const formatTooltip = (value: number | string | undefined) =>
    formatMoney(Number(value ?? 0), currency, language)

  function updateForm<Field extends keyof FormValues>(field: Field, value: FormValues[Field]) {
    setForm((current) => ({ ...current, [field]: value }))
    setDownloadMessage('')
  }

  function addScenario() {
    if (!result || scenarios.length >= 3) return
    const id = scenarioCounter.current
    scenarioCounter.current += 1
    setScenarios((current) => [
      ...current,
      { id, label: `${text.scenarioName} ${id + 1}`, result },
    ])
  }

  function removeScenario(id: number) {
    setScenarios((current) => current.filter((scenario) => scenario.id !== id))
  }

  function exportSchedule() {
    if (!result) return
    try {
      saveCsv(result, language)
      setDownloadMessage(french ? 'Échéancier exporté sur cet appareil.' : 'Schedule exported on this device.')
    } catch {
      setDownloadMessage(french ? 'Impossible de créer le fichier CSV.' : 'Could not create the CSV file.')
    }
  }

  return (
    <>
      <header className="mb-6">
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.16em] text-secondary">
          {demo ? text.syntheticLabel : (french ? 'Simulation locale · sans décision de crédit' : 'Local simulation · no credit decision')}
        </p>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{text.loanTitle}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">{text.loanDescription}</p>
      </header>

      {demo && (
        <p className="mb-4 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm font-semibold" role="status">{text.demoNotice}</p>
      )}
      <p className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-6">
        {french
          ? 'Calcul fixe à taux nominal annuel divisé par 12. Les frais payés au départ ne sont pas financés ; les frais financés sont ajoutés au capital amorti.'
          : 'Fixed-rate calculation using the nominal annual rate divided by 12. Cash-paid fees are not financed; financed fees are added to the amortized principal.'}
        {' '}{text.feeIncluded}
      </p>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <Card className="grid content-start gap-4 p-4 sm:p-5">
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.principal} · {currency}
            <input
              className={selectClasses}
              inputMode="decimal"
              max="100000000"
              min="0"
              onChange={(event) => updateForm('principal', event.target.value)}
              step={currencyDecimalPlaces(currency) === 0 ? '1' : '0.01'}
              type="number"
              value={form.principal}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.currency}
            <select
              className={selectClasses}
              onChange={(event) => setCurrencyOverride(event.target.value as Currency)}
              value={currency}
            >
              {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.annualRate}
            <input className={selectClasses} inputMode="decimal" max="1000" min="0" onChange={(event) => updateForm('annualRate', event.target.value)} step="0.01" type="number" value={form.annualRate} />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.duration}
            <input className={selectClasses} max="600" min="1" onChange={(event) => updateForm('termMonths', event.target.value)} step="1" type="number" value={form.termMonths} />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.upfrontFee} · {currency}
            <input className={selectClasses} inputMode="decimal" min="0" onChange={(event) => updateForm('upfrontFee', event.target.value)} step={currencyDecimalPlaces(currency) === 0 ? '1' : '0.01'} type="number" value={form.upfrontFee} />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.upfrontFeeTreatment}
            <select className={selectClasses} onChange={(event) => updateForm('upfrontFeeMode', event.target.value as LoanInput['upfrontFeeMode'])} value={form.upfrontFeeMode}>
              <option value="cash">{text.payUpfront}</option>
              <option value="financed">{text.financeFee}</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            {text.recurringFee} · {currency}
            <input className={selectClasses} inputMode="decimal" min="0" onChange={(event) => updateForm('recurringFee', event.target.value)} step={currencyDecimalPlaces(currency) === 0 ? '1' : '0.01'} type="number" value={form.recurringFee} />
          </label>
          {simulation.error && <p className="text-sm text-destructive" role="alert">{simulation.error}</p>}
        </Card>

        <div className="grid content-start gap-4">
          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  [text.monthlyPayment, formatMoney(result.monthlyPaymentMinor, currency, language)],
                  [text.totalInterest, formatMoney(result.totalInterestMinor, currency, language)],
                  [text.totalFees, formatMoney(result.totalFeesMinor, currency, language)],
                  [text.financingCost, formatMoney(result.totalFinancingCostMinor, currency, language)],
                ].map(([label, value]) => (
                  <Card className="min-w-0 p-3 sm:p-4" key={label}>
                    <p className="text-xs leading-5 text-muted-foreground">{label}</p>
                    <p className="financial-value mt-2 break-words text-base font-extrabold sm:text-lg">{value}</p>
                  </Card>
                ))}
              </div>
              <Card className="p-4 sm:p-5">
                <h2 className="font-bold">{text.totalRepayment}</h2>
                <p className="financial-value mt-2 text-2xl font-extrabold text-primary">{formatMoney(result.totalRepaymentMinor, currency, language)}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.monthlyPaymentNote}</p>
                {form.upfrontFeeMode === 'financed' && result.input.upfrontFeeMinor > 0 && (
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">{text.feeIncluded}</p>
                )}
              </Card>
              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                <Card className="min-w-0 p-4">
                  <h2 className="text-sm font-bold">{text.principalInterestChart}</h2>
                  <div className="mt-3 h-56 min-w-0">
                    <ResponsiveContainer height="100%" width="100%">
                      <BarChart data={result.schedule} margin={{ top: 5, right: 3, left: -20, bottom: 0 }}>
                        <CartesianGrid stroke="var(--cb-border)" strokeDasharray="3 5" vertical={false} />
                        <XAxis dataKey="paymentNumber" interval="preserveStartEnd" tick={{ fontSize: 9, fill: 'var(--cb-muted-foreground)' }} />
                        <YAxis tick={{ fontSize: 9, fill: 'var(--cb-muted-foreground)' }} tickFormatter={(value) => new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', { notation: 'compact' }).format(value / (currencyDecimalPlaces(currency) === 0 ? 1 : 100))} />
                        <Tooltip formatter={(value) => formatTooltip(Number(value ?? 0))} />
                        <Legend />
                        <Bar dataKey="principalMinor" fill="var(--cb-chart-1)" name={text.principalRepaid} stackId="payment" />
                        <Bar dataKey="interestMinor" fill="var(--cb-chart-4)" name={text.interest} stackId="payment" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card className="min-w-0 p-4">
                  <h2 className="text-sm font-bold">{text.balanceChart}</h2>
                  <div className="mt-3 h-56 min-w-0">
                    <ResponsiveContainer height="100%" width="100%">
                      <LineChart data={result.schedule} margin={{ top: 5, right: 3, left: -20, bottom: 0 }}>
                        <CartesianGrid stroke="var(--cb-border)" strokeDasharray="3 5" vertical={false} />
                        <XAxis dataKey="paymentNumber" interval="preserveStartEnd" tick={{ fontSize: 9, fill: 'var(--cb-muted-foreground)' }} />
                        <YAxis tick={{ fontSize: 9, fill: 'var(--cb-muted-foreground)' }} tickFormatter={(value) => new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', { notation: 'compact' }).format(value / (currencyDecimalPlaces(currency) === 0 ? 1 : 100))} />
                        <Tooltip formatter={(value) => formatTooltip(Number(value ?? 0))} />
                        <Line dataKey="closingBalanceMinor" dot={false} name={text.closingBalance} stroke="var(--cb-chart-2)" strokeWidth={2} type="monotone" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>
            </>
          ) : (
            <Card className="p-5 text-sm text-muted-foreground" role="status">{text.validationError}</Card>
          )}
        </div>
      </div>

      {result && (
        <>
          <Card className="mt-4 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-bold">{text.paymentSchedule}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{result.schedule.length} {french ? 'échéances' : 'payments'} · {currency}</p>
              </div>
              <Button onClick={exportSchedule} type="button" variant="outline">{text.exportSchedule}</Button>
            </div>
            {downloadMessage && <p className="mt-2 text-xs text-muted-foreground" role="status">{downloadMessage}</p>}
            <div className="mt-4 max-h-[34rem] overflow-auto rounded-xl border border-border">
              <table className="min-w-[740px] w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-surface text-muted-foreground">
                  <tr>{[text.paymentNumber, text.openingBalance, text.paymentAmount, text.principalRepaid, text.interest, text.closingBalance].map((heading) => <th className="border-b border-border p-2.5 font-semibold" key={heading}>{heading}</th>)}</tr>
                </thead>
                <tbody>
                  {result.schedule.map((entry) => (
                    <tr className="border-b border-border last:border-0" key={entry.paymentNumber}>
                      <td className="p-2.5">{entry.paymentNumber}</td>
                      <td className="financial-value p-2.5">{formatMoney(entry.openingBalanceMinor, currency, language)}</td>
                      <td className="financial-value p-2.5 font-semibold">{formatMoney(entry.paymentMinor, currency, language)}</td>
                      <td className="financial-value p-2.5">{formatMoney(entry.principalMinor, currency, language)}</td>
                      <td className="financial-value p-2.5">{formatMoney(entry.interestMinor, currency, language)}</td>
                      <td className="financial-value p-2.5">{formatMoney(entry.closingBalanceMinor, currency, language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="mt-4 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-bold">{text.scenarioTitle}</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.scenarioCurrencies} {text.noBestScenario}</p>
              </div>
              <Button disabled={scenarios.length >= 3} onClick={addScenario} type="button" variant="outline">
                {text.saveScenario} ({scenarios.length}/3)
              </Button>
            </div>
            {scenarios.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{text.scenarioLimit}</p>
            ) : (
              <div className="mt-4 grid gap-4">
                {[...groupedScenarios].map(([groupCurrency]) => (
                  <div className="overflow-x-auto" key={groupCurrency}>
                    <h3 className="mb-2 text-sm font-bold">{groupCurrency}</h3>
                    <table className="min-w-[720px] w-full border-collapse text-left text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>{[text.scenarioName, text.principal, text.annualRate, text.duration, text.monthlyPayment, text.totalInterest, text.totalFees, text.financingCost, text.removeScenario].map((heading) => <th className="p-2.5 font-semibold" key={heading}>{heading}</th>)}</tr>
                      </thead>
                      <tbody>
                        {scenarios.filter(({ result: scenario }) => scenario.input.currency === groupCurrency).map(({ id, label, result: scenario }) => (
                          <tr className="border-b border-border" key={id}>
                            <td className="p-2.5 font-semibold">{label}</td>
                            <td className="financial-value p-2.5">{formatMoney(scenario.input.principalMinor, groupCurrency, language)}</td>
                            <td className="p-2.5">{scenario.input.annualRatePercent}%</td>
                            <td className="p-2.5">{scenario.input.termMonths}</td>
                            <td className="financial-value p-2.5">{formatMoney(scenario.monthlyPaymentMinor, groupCurrency, language)}</td>
                            <td className="financial-value p-2.5">{formatMoney(scenario.totalInterestMinor, groupCurrency, language)}</td>
                            <td className="financial-value p-2.5">{formatMoney(scenario.totalFeesMinor, groupCurrency, language)}</td>
                            <td className="financial-value p-2.5">{formatMoney(scenario.totalFinancingCostMinor, groupCurrency, language)}</td>
                            <td className="p-2.5">
                              <Button onClick={() => removeScenario(id)} type="button" variant="outline">
                                {text.removeScenario}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="mt-4 p-4 sm:p-5">
            <h2 className="font-bold">{text.cashFlowTitle}</h2>
            {loading ? (
              <p className="mt-2 text-sm text-muted-foreground">{french ? 'Chargement des registres locaux…' : 'Loading local records…'}</p>
            ) : !business || !isValidTimeZone(business.timezone) || !cashFlow || cashFlow.recordedMonths === 0 ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{text.cashFlowNoData}</p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <p className="rounded-xl bg-muted/50 p-3 text-xs"><span className="block text-muted-foreground">{text.cashFlowPeriod}</span><strong>{cashFlow.periodStart} – {cashFlow.periodEnd}</strong></p>
                <p className="rounded-xl bg-muted/50 p-3 text-xs"><span className="block text-muted-foreground">{text.recordedMonths}</span><strong>{cashFlow.recordedMonths}/{cashFlow.expectedMonths}</strong></p>
                <p className="rounded-xl bg-muted/50 p-3 text-xs"><span className="block text-muted-foreground">{text.averageRecordedMonth}</span><strong className="financial-value">{cashFlow.averageRecordedMonthMinor === null ? '—' : formatMoney(cashFlow.averageRecordedMonthMinor, currency, language)}</strong></p>
                <p className="rounded-xl bg-muted/50 p-3 text-xs">
                  {cashFlowRatio === null
                    ? text.noPositiveAverage
                    : <>{text.paymentShare} <strong>{cashFlowRatio.toFixed(1)}%</strong> {text.paymentShareSuffix}</>}
                </p>
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-muted-foreground">{text.educationalOnly}</p>
          </Card>

        </>
      )}
    </>
  )
}
