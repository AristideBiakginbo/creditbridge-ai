import { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarRange, ChartNoAxesCombined, LoaderCircle } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useLanguage } from '../../app/providers/useLanguage'
import { useDemoData } from '../../app/providers/useDemoData'
import { PageHeader } from '../../components/common/PageHeader'
import { PageMeta } from '../../components/common/PageMeta'
import { Card } from '../../components/ui/Card'
import { useLocalBusinessData } from '../financial-tools/useLocalBusinessData'
import type { Currency } from '../../lib/finance/currencies'
import {
  calculateAdvancedAnalytics,
  groupAnalyticsActivityByDay,
  type AnalyticsPeriod,
  type DailyActivity,
} from '../../lib/finance/advancedAnalytics'
import { demoPassportBusiness, toDemoPassportRecord } from '../../demo/financialRecords'

const periods: AnalyticsPeriod[] = ['7-days', '30-days', '90-days', 'current-month', 'all']

export function AnalyticsPage() {
  const { pathname } = useLocation()
  return pathname.startsWith('/demo/')
    ? <DemoAnalyticsWorkspace />
    : <PrivateAnalyticsWorkspace />
}

function PrivateAnalyticsWorkspace() {
  const data = useLocalBusinessData()
  const { language } = useLanguage()
  if (data.loading) return <LoadingPage />
  if (!data.business) return <UnavailablePage />
  return (
    <AnalyticsWorkspace
      business={data.business}
      language={language}
      scope={{ ownerId: data.business.ownerId, businessId: data.business.id }}
      transactions={data.transactions}
    />
  )
}

function DemoAnalyticsWorkspace() {
  const { transactions } = useDemoData()
  const { language } = useLanguage()
  const records = useMemo(() => transactions.map(toDemoPassportRecord), [transactions])
  return (
    <AnalyticsWorkspace
      business={demoPassportBusiness}
      demo
      language={language}
      scope={{ ownerId: demoPassportBusiness.ownerId, businessId: demoPassportBusiness.id }}
      transactions={records}
    />
  )
}

function AnalyticsWorkspace({
  business,
  demo = false,
  language,
  scope,
  transactions,
}: {
  business: { currency: Currency; timezone: string }
  demo?: boolean
  language: 'en' | 'fr'
  scope: { ownerId: string; businessId: string }
  transactions: Parameters<typeof calculateAdvancedAnalytics>[0]
}) {
  const french = language === 'fr'
  const [period, setPeriod] = useState<AnalyticsPeriod>('30-days')
  const [currency, setCurrency] = useState<Currency>(business.currency)
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 0)
    return () => window.clearTimeout(timer)
  }, [])

  const availableCurrencies = useMemo(
    () => [...new Set([business.currency, ...transactions.map(({ currency: itemCurrency }) => itemCurrency)])]
      .sort(),
    [business.currency, transactions],
  )
  const analysis = useMemo(() => {
    if (!now) return null
    try {
      const comparison = calculateAdvancedAnalytics(
        transactions,
        scope,
        currency,
        period,
        now,
        business.timezone,
      )
      const daily = groupAnalyticsActivityByDay(
        transactions,
        scope,
        currency,
        comparison.currentWindow,
      )
      return { comparison, daily, error: '' as const }
    } catch {
      return { comparison: null, daily: [] as DailyActivity[], error: true as const }
    }
  }, [business.timezone, currency, now, period, scope, transactions])

  const copy = {
    title: french ? 'Analyses financières' : 'Financial analytics',
    description: french
      ? 'Analyse locale des transactions sélectionnées, selon la devise et le fuseau horaire de l’entreprise.'
      : 'Local analysis of selected transactions, separated by currency and using the business timezone.',
    period: french ? 'Période' : 'Period',
    currency: french ? 'Devise' : 'Currency',
    recordedIncome: french ? 'Revenus enregistrés' : 'Recorded income',
    recordedExpenses: french ? 'Dépenses enregistrées' : 'Recorded expenses',
    net: french ? 'Flux net enregistré' : 'Recorded net cash flow',
    records: french ? 'Transactions enregistrées' : 'Recorded transactions',
    current: french ? 'Période sélectionnée' : 'Selected period',
    previous: french ? 'Période précédente comparable' : 'Previous equivalent period',
    trend: french ? 'Activité quotidienne' : 'Daily activity',
    categories: french ? 'Catégories de dépenses' : 'Expense categories',
    noRecords: french ? 'Aucune transaction enregistrée pour cette sélection.' : 'No recorded transactions match this selection.',
    all: french ? 'Toute la période' : 'All time',
    '7-days': french ? '7 derniers jours' : 'Last 7 days',
    '30-days': french ? '30 derniers jours' : 'Last 30 days',
    '90-days': french ? '90 derniers jours' : 'Last 90 days',
    'current-month': french ? 'Mois en cours' : 'Current month',
    history: french ? 'Ces chiffres décrivent uniquement les transactions saisies, pas un solde bancaire ni un bénéfice certifié.' : 'These figures describe only entered transactions, not a bank balance or certified profit.',
    error: french ? 'Les données sélectionnées ne peuvent pas être analysées. Vérifiez le fuseau horaire et les totaux.' : 'The selected data could not be analyzed. Check the timezone and totals.',
    previousUnavailable: french ? 'Aucune période précédente comparable' : 'No comparable previous period',
    businesses: french ? 'Les données de démonstration sont synthétiques.' : 'Demonstration data is synthetic.',
    noCategory: french ? 'Aucune dépense enregistrée.' : 'No recorded expenses.',
    income: french ? 'Revenus' : 'Income',
    expenses: french ? 'Dépenses' : 'Expenses',
    businessTimezone: french ? `Fuseau horaire : ${business.timezone}` : `Business timezone: ${business.timezone}`,
  }
  const current = analysis?.comparison?.current
  const previous = analysis?.comparison?.previous
  const topCategories = current?.categories
    .filter(({ type }) => type === 'expense')
    .slice(0, 6) ?? []

  return (
    <>
      <PageMeta description={copy.description} title={copy.title} />
      <PageHeader
        description={copy.description}
        eyebrow={french ? 'Outils locaux' : 'Local tools'}
        title={copy.title}
      >
        <span className="flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
          <ChartNoAxesCombined aria-hidden="true" size={15} />{copy.businessTimezone}
        </span>
      </PageHeader>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold text-foreground" htmlFor="analytics-period">
            {copy.period}
            <span className="relative mt-2 block">
              <CalendarRange aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
              <select
                className="min-h-11 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                id="analytics-period"
                onChange={(event) => setPeriod(event.target.value as AnalyticsPeriod)}
                value={period}
              >
                {periods.map((value) => <option key={value} value={value}>{copy[value]}</option>)}
              </select>
            </span>
          </label>
          <label className="text-xs font-bold text-foreground" htmlFor="analytics-currency">
            {copy.currency}
            <select
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              id="analytics-currency"
              onChange={(event) => setCurrency(event.target.value as Currency)}
              value={currency}
            >
              {availableCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        {demo && <p className="mt-3 text-xs text-warning">{copy.businesses}</p>}
      </Card>

      {!analysis && (
        <div className="grid min-h-48 place-items-center">
          <LoaderCircle aria-label={french ? 'Chargement' : 'Loading'} className="animate-spin text-primary" size={24} />
        </div>
      )}
      {analysis?.error && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">{copy.error}</p>
      )}
      {analysis && !analysis.error && current && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label={copy.recordedIncome} value={formatCurrency(current.incomeMinor, currency, language)} comparison={previous ? formatCurrency(previous.incomeMinor, currency, language) : undefined} previousLabel={copy.previous} />
            <MetricCard label={copy.recordedExpenses} value={formatCurrency(current.expenseMinor, currency, language)} comparison={previous ? formatCurrency(previous.expenseMinor, currency, language) : undefined} previousLabel={copy.previous} />
            <MetricCard label={copy.net} value={formatCurrency(current.netCashFlowMinor, currency, language)} comparison={previous ? formatCurrency(previous.netCashFlowMinor, currency, language) : undefined} previousLabel={copy.previous} />
            <MetricCard label={copy.records} value={String(current.transactionCount)} comparison={previous ? String(previous.transactionCount) : undefined} previousLabel={copy.previous} />
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-foreground">{copy.trend}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{copy.current}</p>
                </div>
                <BarChart3 aria-hidden="true" className="text-primary" size={19} />
              </div>
              <div aria-label={copy.trend} className="mt-4 space-y-3" role="img">
                {analysis.daily.slice(-14).map((day) => (
                  <DailyBars currency={currency} day={day} key={day.date} language={language} />
                ))}
                {!analysis.daily.length && <p className="py-8 text-center text-sm text-muted-foreground">{copy.noRecords}</p>}
              </div>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">{copy.history}</p>
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-bold text-foreground">{copy.categories}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{copy.current}</p>
              <div className="mt-4 space-y-3">
                {topCategories.map(({ category, amountMinor }) => (
                  <div className="flex items-center justify-between gap-3 border-b border-border pb-2 text-sm" key={category}>
                    <span className="truncate text-foreground">{category}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatCurrency(amountMinor, currency, language)}</span>
                  </div>
                ))}
                {!topCategories.length && <p className="py-8 text-center text-sm text-muted-foreground">{copy.noCategory}</p>}
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  )
}

function MetricCard({
  comparison,
  label,
  previousLabel,
  value,
}: {
  comparison?: string
  label: string
  previousLabel: string
  value: string
}) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-2 break-words font-display text-xl font-extrabold tabular-nums text-foreground">{value}</p>
      {comparison !== undefined && (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{previousLabel}: <span className="font-semibold text-foreground">{comparison}</span></p>
      )}
    </Card>
  )
}

function DailyBars({
  currency,
  day,
  language,
}: {
  currency: Currency
  day: DailyActivity
  language: 'en' | 'fr'
}) {
  const maximum = Math.max(day.incomeMinor, day.expenseMinor, 1)
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB'
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 text-xs">
      <time className="text-muted-foreground" dateTime={day.date}>
        {new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T12:00:00Z`))}
      </time>
      <div className="space-y-1.5">
        <div aria-label={`${language === 'fr' ? 'Revenus' : 'Income'} ${currency}`} className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-secondary" style={{ width: `${Math.min(100, day.incomeMinor / maximum * 100)}%` }} />
        </div>
        <div aria-label={`${language === 'fr' ? 'Dépenses' : 'Expenses'} ${currency}`} className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-warning" style={{ width: `${Math.min(100, day.expenseMinor / maximum * 100)}%` }} />
        </div>
      </div>
      <span className="tabular-nums text-muted-foreground">{day.transactionCount}</span>
    </div>
  )
}

function formatCurrency(amountMinor: number, currency: Currency, language: 'en' | 'fr'): string {
  const fractionDigits = currency === 'XAF' || currency === 'XOF' ? 0 : 2
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amountMinor / (10 ** fractionDigits))
}

function LoadingPage() {
  const { language } = useLanguage()
  return (
    <div className="grid min-h-56 place-items-center text-center">
      <div>
        <LoaderCircle aria-hidden="true" className="mx-auto animate-spin text-primary" size={24} />
        <p className="mt-3 text-sm text-muted-foreground">{language === 'fr' ? 'Chargement des données locales…' : 'Loading local business data…'}</p>
      </div>
    </div>
  )
}

function UnavailablePage() {
  const { language } = useLanguage()
  return (
    <Card className="p-5 text-sm text-muted-foreground">
      {language === 'fr' ? 'Créez ou sélectionnez une entreprise pour consulter les analyses.' : 'Create or select a business to view analytics.'}
    </Card>
  )
}
