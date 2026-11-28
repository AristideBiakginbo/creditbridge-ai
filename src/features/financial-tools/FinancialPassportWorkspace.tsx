import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../app/providers/useLanguage'
import { PageHeader } from '../../components/common/PageHeader'
import { PageMeta } from '../../components/common/PageMeta'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { selectClasses } from '../../components/ui/fields'
import type { Currency } from '../../lib/finance/currencies'
import {
  calculateDocumentationReadiness,
  calculatePassportMetrics,
  getPassportDateWindow,
  selectPassportTransactions,
  type PassportBusiness,
  type PassportPeriod,
  type PassportRecord,
  type SupportingDocumentDeclarations,
} from '../../lib/finance/financialPassport'
import { getTransactionCategoryLabel } from '../../lib/finance/transactionCategories'
import { isValidTimeZone } from '../../lib/time/timezone'
import { financialToolsCopy } from './copy'
import { generateFinancialPassportPdf } from '../../lib/reports/financialPassportPdf'

interface FinancialPassportWorkspaceProps {
  business: PassportBusiness | null
  transactions: PassportRecord[]
  loading: boolean
  demo: boolean
  isScopeCurrent: () => boolean
}

const readinessLabelKeys: Record<string, keyof typeof financialToolsCopy.en> = {
  profile: 'businessProfile',
  income: 'income',
  expenses: 'expenses',
  categories: 'categories',
  'required-fields': 'transactionCount',
  history: 'reportingPeriod',
  'sales-invoices': 'salesInvoices',
  receipts: 'receipts',
  'business-registration': 'businessRegistration',
  'passport-export': 'exportPdf',
}

const recommendationKeys: Record<string, keyof typeof financialToolsCopy.en> = {
  profile: 'recProfile',
  income: 'recIncome',
  expenses: 'recExpenses',
  categories: 'recCategories',
  'required-fields': 'recRequired',
  history: 'recHistory',
  'sales-invoices': 'recSalesInvoices',
  receipts: 'recReceipts',
  'business-registration': 'recBusinessRegistration',
  'passport-export': 'recExport',
}

function formatMoney(
  amountMinor: number,
  currency: Currency,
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

function formatDate(value: string | null, language: 'en' | 'fr'): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`))
}

export function FinancialPassportWorkspace({
  business,
  transactions,
  loading,
  demo,
  isScopeCurrent,
}: FinancialPassportWorkspaceProps) {
  const { language } = useLanguage()
  const french = language === 'fr'
  const text = financialToolsCopy[language]
  const [period, setPeriod] = useState<PassportPeriod>('all')
  const [currencyOverride, setCurrencyOverride] = useState<Currency>()
  const currency = currencyOverride ?? business?.currency ?? transactions[0]?.currency ?? 'MAD'
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [includeTransactions, setIncludeTransactions] = useState(false)
  const [declarations, setDeclarations] = useState<SupportingDocumentDeclarations>({
    salesInvoices: false,
    receipts: false,
    businessRegistration: false,
  })
  const [isExporting, setIsExporting] = useState(false)
  const [exportMessage, setExportMessage] = useState('')
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 0)
    return () => window.clearTimeout(timer)
  }, [])
  const timeZoneIsValid = Boolean(business && isValidTimeZone(business.timezone))
  const rangeResult = useMemo(() => {
    if (!business || !timeZoneIsValid || !now) return { window: undefined, error: false }
    try {
      return {
        window: getPassportDateWindow(
          period,
          now,
          business.timezone,
          period === 'custom' ? { start: customStart, end: customEnd } : undefined,
        ),
        error: false,
      }
    } catch {
      return { window: undefined, error: true }
    }
  }, [business, customEnd, customStart, now, period, timeZoneIsValid])

  const availableCurrencies = useMemo(
    () => [...new Set<Currency>([
      business?.currency ?? 'MAD',
      ...transactions.map(({ currency: itemCurrency }) => itemCurrency),
    ])],
    [business?.currency, transactions],
  )
  const scope = useMemo(
    () => ({
      ownerId: business?.ownerId ?? '',
      businessId: business?.id ?? '',
    }),
    [business?.id, business?.ownerId],
  )
  const reportTransactions = useMemo(
    () => selectPassportTransactions(
      transactions,
      scope,
      currency,
      rangeResult.window,
    ),
    [currency, rangeResult.window, scope, transactions],
  )
  const metrics = useMemo(
    () => calculatePassportMetrics(reportTransactions),
    [reportTransactions],
  )
  const currencyTransactions = useMemo(
    () => selectPassportTransactions(transactions, scope, currency),
    [currency, scope, transactions],
  )
  const readiness = useMemo(
    () => calculateDocumentationReadiness(business, currencyTransactions, declarations),
    [business, currencyTransactions, declarations],
  )
  const periodLabel = (() => {
    if (period === '30-days') return text.period30
    if (period === '90-days') return text.period90
    if (period === 'current-month') return text.currentMonth
    if (period === 'previous-month') return text.previousMonth
    if (period === 'custom') return `${customStart || '—'} – ${customEnd || '—'}`
    return text.allTime
  })()
  const checkLabels = Object.fromEntries(
    Object.entries(readinessLabelKeys).map(([id, key]) => [id, text[key]]),
  )
  const recommendationLabels = Object.fromEntries(
    Object.entries(recommendationKeys).map(([id, key]) => [id, text[key]]),
  )
  const chartData = metrics.monthlyCashFlow.slice(-12).map((item) => ({
    ...item,
    label: new Intl.DateTimeFormat(french ? 'fr-FR' : 'en-MA', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(`${item.month}-01T00:00:00.000Z`)),
  }))
  const expenseCategories = metrics.categories
    .filter(({ type }) => type === 'expense')
    .slice(0, 8)
    .map((item) => ({ ...item, label: getTransactionCategoryLabel(item.category, language) }))
  const incomeCategories = metrics.categories.filter(({ type }) => type === 'income')
  const currencyFormatter = (value: number) => formatMoney(value, currency, language)
  async function exportPdf() {
    if (!business || !timeZoneIsValid || rangeResult.error || !isScopeCurrent()) {
      setExportMessage(!isScopeCurrent() ? text.workspaceChanged : text.timezoneInvalid)
      return
    }
    setIsExporting(true)
    setExportMessage('')
    try {
      await generateFinancialPassportPdf({
        business,
        currency,
        periodLabel,
        metrics,
        transactions: reportTransactions,
        readiness,
        checkLabels,
        language,
        timeZone: business.timezone,
        generatedAt: new Date(),
        includeTransactions,
        demo,
        isScopeCurrent,
      })
      if (isScopeCurrent()) setExportMessage(text.exportSuccess)
    } catch (error) {
      if (error instanceof Error && error.message === 'workspace-changed') {
        setExportMessage(text.workspaceChanged)
      } else {
        setExportMessage(text.exportError)
      }
    } finally {
      if (isScopeCurrent()) setIsExporting(false)
    }
  }

  const profileRows = business
    ? [
        [french ? 'Entreprise' : 'Business', business.name],
        [french ? 'Secteur' : 'Sector', business.sector],
        [french ? 'Pays' : 'Country', business.country],
        [french ? 'Type' : 'Type', business.businessType],
        [french ? 'Fuseau horaire' : 'Timezone', business.timezone],
      ]
    : []

  return (
    <>
      <PageMeta description={text.passportDescription} title={text.passportTitle} />
      <PageHeader
        description={text.passportDescription}
        eyebrow={demo ? text.demoNotice : (french ? 'Espace professionnel · données locales' : 'Business workspace · local records')}
        title={text.passportTitle}
      >
        <Link className="min-h-10 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted" to={demo ? '/demo/transactions' : '/app/transactions'}>
          {text.viewTransactions}
        </Link>
      </PageHeader>

      {demo && (
        <p className="mb-4 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm font-semibold" role="status">
          {text.demoNotice}
        </p>
      )}

      <p className="mb-5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-6 text-foreground">
        {text.passportDisclaimer}
      </p>

      {loading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground" role="status">
          {french ? 'Chargement des registres locaux…' : 'Loading local records…'}
        </Card>
      ) : !business ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {text.noTransactions}
        </Card>
      ) : (
        <>
          {!timeZoneIsValid && (
            <p className="mb-4 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm" role="alert">
              {text.timezoneInvalid}{' '}
              {!demo && <Link className="font-bold text-primary underline" to="/app/settings">{text.openSettings}</Link>}
            </p>
          )}

          <div className="grid gap-4 xl:grid-cols-[1.4fr_0.8fr]">
            <Card className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
                {text.reportingPeriod}
                <select
                  className={selectClasses}
                  onChange={(event) => setPeriod(event.target.value as PassportPeriod)}
                  value={period}
                >
                  <option value="30-days">{text.period30}</option>
                  <option value="90-days">{text.period90}</option>
                  <option value="current-month">{text.currentMonth}</option>
                  <option value="previous-month">{text.previousMonth}</option>
                  <option value="all">{text.allTime}</option>
                  <option value="custom">{text.custom}</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
                {text.currency}
                <select
                  className={selectClasses}
                  onChange={(event) => setCurrencyOverride(event.target.value as Currency)}
                  value={currency}
                >
                  {availableCurrencies.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              {period === 'custom' && (
                <>
                  <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
                    {text.fromDate}
                    <input className={selectClasses} onChange={(event) => setCustomStart(event.target.value)} type="date" value={customStart} />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
                    {text.toDate}
                    <input className={selectClasses} onChange={(event) => setCustomEnd(event.target.value)} type="date" value={customEnd} />
                  </label>
                </>
              )}
              {rangeResult.error && (
                <p className="text-sm text-destructive sm:col-span-2" role="alert">
                  {timeZoneIsValid
                    ? (french ? 'Sélectionnez une période personnalisée valide.' : 'Select a valid custom date range.')
                    : text.timezoneInvalid}
                </p>
              )}
            </Card>
            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-bold text-foreground">{text.businessProfile}</h2>
              <dl className="mt-3 grid gap-2 text-xs">
                {profileRows.map(([label, value]) => (
                  <div className="flex justify-between gap-3" key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="max-w-[65%] break-words text-right font-semibold text-foreground">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              [text.income, formatMoney(metrics.incomeMinor, currency, language)],
              [text.expenses, formatMoney(metrics.expenseMinor, currency, language)],
              [text.net, formatMoney(metrics.netCashFlowMinor, currency, language)],
              [text.transactionCount, String(metrics.transactionCount)],
            ].map(([label, value]) => (
              <Card className="min-w-0 p-4 sm:p-5" key={label}>
                <p className="text-xs font-semibold leading-5 text-muted-foreground">{label}</p>
                <p className="financial-value mt-2 break-words text-lg font-extrabold text-foreground sm:text-xl">{value}</p>
              </Card>
            ))}
          </div>

          {metrics.transactionCount === 0 && (
            <p className="mt-4 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm leading-6" role="status">
              {text.noReportData}
            </p>
          )}

          <Card className="mt-4 p-4 sm:p-5">
            <h2 className="text-base font-bold">{french ? 'Indicateurs' : 'Financial indicators'}</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.methodologyBody}</p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                [text.averageIncome, metrics.averageRecordedIncomeMinor === null ? '—' : formatMoney(metrics.averageRecordedIncomeMinor, currency, language)],
                [text.averageExpense, metrics.averageRecordedExpenseMinor === null ? '—' : formatMoney(metrics.averageRecordedExpenseMinor, currency, language)],
                [text.expenseRatio, metrics.expenseToIncomeRatio === null ? '—' : `${(metrics.expenseToIncomeRatio * 100).toFixed(1)}%`],
                [text.netMargin, metrics.netCashFlowMargin === null ? '—' : `${(metrics.netCashFlowMargin * 100).toFixed(1)}%`],
                [text.daysWithRecords, String(metrics.daysWithRecords)],
                [text.earliestDate, formatDate(metrics.earliestTransactionDate, language)],
                [text.latestDate, formatDate(metrics.latestTransactionDate, language)],
                [french ? 'Mois avec registres' : 'Months with records', String(metrics.monthsWithRecords)],
              ].map(([label, value]) => (
                <div className="min-w-0 rounded-xl bg-muted/50 p-3" key={label}>
                  <dt className="text-[0.68rem] leading-5 text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-bold text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-2">
            <Card className="min-w-0 p-4 sm:p-5">
              <h2 className="font-bold">{text.incomeExpenseChart}</h2>
              {chartData.length === 0 ? (
                <p className="grid h-60 place-items-center text-center text-sm text-muted-foreground">{text.noCategoryData}</p>
              ) : (
                <div aria-label={text.incomeExpenseChart} className="mt-4 h-64 min-w-0" role="img">
                  <ResponsiveContainer height="100%" width="100%">
                    <BarChart data={chartData} margin={{ top: 5, right: 5, left: -18, bottom: 0 }}>
                      <CartesianGrid stroke="var(--cb-border)" strokeDasharray="3 5" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: 'var(--cb-muted-foreground)', fontSize: 10 }} />
                      <YAxis tick={{ fill: 'var(--cb-muted-foreground)', fontSize: 10 }} tickFormatter={(value) => new Intl.NumberFormat(french ? 'fr-FR' : 'en-MA', { notation: 'compact' }).format(value / (currency === 'XAF' || currency === 'XOF' ? 1 : 100))} />
                      <Tooltip formatter={(value) => currencyFormatter(Number(value ?? 0))} />
                      <Legend />
                      <Bar dataKey="incomeMinor" fill="var(--cb-chart-1)" name={french ? 'Revenus' : 'Income'} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expenseMinor" fill="var(--cb-chart-4)" name={french ? 'Dépenses' : 'Expenses'} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card className="min-w-0 p-4 sm:p-5">
              <h2 className="font-bold">{text.categories}</h2>
              <div className="mt-4 grid gap-5 md:grid-cols-2">
                <div className="min-w-0">
                  <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{text.expenseCategory}</h3>
                  {expenseCategories.length === 0 ? (
                    <p className="py-5 text-sm text-muted-foreground">{text.noCategoryData}</p>
                  ) : (
                    <div aria-label={text.expenseCategory} className="h-56 min-w-0" role="img">
                      <ResponsiveContainer height="100%" width="100%">
                        <BarChart data={expenseCategories} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="var(--cb-border)" strokeDasharray="3 5" horizontal={false} />
                          <XAxis hide type="number" />
                          <YAxis dataKey="label" type="category" width={94} tick={{ fill: 'var(--cb-muted-foreground)', fontSize: 9 }} />
                          <Tooltip formatter={(value) => currencyFormatter(Number(value ?? 0))} />
                          <Bar dataKey="amountMinor" fill="var(--cb-chart-4)" name={text.expenses} radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{text.incomeCategory}</h3>
                  {incomeCategories.length === 0 ? (
                    <p className="py-5 text-sm text-muted-foreground">{text.noCategoryData}</p>
                  ) : (
                    <ul className="grid gap-2">
                      {incomeCategories.slice(0, 8).map((item) => (
                        <li className="flex justify-between gap-2 border-b border-border py-1.5 text-xs" key={item.category}>
                          <span className="truncate">{getTransactionCategoryLabel(item.category, language)}</span>
                          <span className="financial-value shrink-0 font-semibold">{formatMoney(item.amountMinor, currency, language)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          </div>

          <Card className="mt-4 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold">{text.readiness}</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.readinessDescription} {french ? 'Basé sur l’historique complet de la devise sélectionnée.' : 'Based on the full history for the selected currency.'}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-muted-foreground">{text.completeness}</p>
                <p className="financial-value text-2xl font-extrabold text-primary">{readiness.percent}%</p>
                <p className="text-xs text-muted-foreground">{readiness.completed}/{readiness.total} {french ? 'critères égaux' : 'equal criteria'}</p>
              </div>
            </div>
            <div aria-label={`${readiness.percent}% ${text.completeness}`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={readiness.percent} className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar">
              <div className="h-full rounded-full bg-primary" style={{ width: `${readiness.percent}%` }} />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {readiness.checks.map((check) => (
                <div className="rounded-xl border border-border p-3" key={check.id}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{checkLabels[check.id]}</p>
                    <span className={`shrink-0 text-[0.65rem] font-bold ${check.complete ? 'text-success' : 'text-muted-foreground'}`}>
                      {check.complete ? text.complete : text.needsAttention}
                    </span>
                  </div>
                  <p className="mt-1 text-[0.68rem] text-muted-foreground">
                    {check.source === 'user-reported' ? text.userReported : text.localRecords}
                  </p>
                  {!check.complete && (
                    <p className="mt-1 text-xs leading-5 text-foreground">
                      {recommendationLabels[check.recommendation]}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">{text.supportDocuments}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {([
                  ['salesInvoices', text.salesInvoices],
                  ['receipts', text.receipts],
                  ['businessRegistration', text.businessRegistration],
                ] as const).map(([field, label]) => (
                  <label className="flex min-h-11 items-center gap-2 text-xs" key={field}>
                    <input
                      checked={declarations[field]}
                      className="size-4 accent-primary"
                      onChange={(event) => setDeclarations((current) => ({ ...current, [field]: event.target.checked }))}
                      type="checkbox"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[0.68rem] text-muted-foreground">{text.userReported}: {french ? 'les cases cochées ne sont pas vérifiées automatiquement et aucun fichier n’est stocké.' : 'checked items are not independently verified, and no files are stored here.'}</p>
            </div>
          </Card>

          <Card className="mt-4 grid gap-4 p-4 sm:p-5 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="min-w-0">
              <h2 className="font-bold">{text.reportControls}</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.localOnly}</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.methodologyBody}</p>
              <label className="mt-3 flex min-h-10 items-center gap-2 text-sm">
                <input checked={includeTransactions} className="size-4 accent-primary" onChange={(event) => setIncludeTransactions(event.target.checked)} type="checkbox" />
                <span>{text.includeAppendix}</span>
              </label>
            </div>
            <Button
              disabled={!business || !timeZoneIsValid || rangeResult.error || isExporting || !isScopeCurrent()}
              onClick={() => void exportPdf()}
              type="button"
            >
              {isExporting ? text.exporting : text.exportPdf}
            </Button>
            {exportMessage && (
              <p className="text-sm text-muted-foreground lg:col-span-2" role="status">{exportMessage}</p>
            )}
          </Card>
        </>
      )}
    </>
  )
}
