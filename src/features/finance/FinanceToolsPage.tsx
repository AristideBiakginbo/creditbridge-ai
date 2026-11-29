import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  LoaderCircle,
  Plus,
  Target,
  Trash2,
} from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../app/providers/useAuth'
import { useLanguage } from '../../app/providers/useLanguage'
import { PageHeader } from '../../components/common/PageHeader'
import { PageMeta } from '../../components/common/PageMeta'
import { Dialog } from '../../components/common/Dialog'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useLocalBusinessData } from '../financial-tools/useLocalBusinessData'
import {
  LocalFinanceRepository,
} from '../../lib/db/financeRepository'
import type {
  LocalBudget,
  LocalObligation,
  LocalSavingsGoal,
} from '../../lib/db/financeSchema'
import type { LocalTransaction } from '../../lib/db/schema'
import { amountToMinor } from '../../lib/db/transactionRepository'
import { deriveLocalReminders, type LocalReminder } from '../../lib/finance/localReminders'
import type { Currency } from '../../lib/finance/currencies'
import { getDateWindow } from '../../lib/finance/localTransactionAnalytics'
import { getTransactionCategoryLabel } from '../../lib/finance/transactionCategories'
import { formatDateOnly } from '../../lib/time/timezone'

interface FinanceData {
  budgets: LocalBudget[]
  goals: LocalSavingsGoal[]
  contributions: Awaited<ReturnType<LocalFinanceRepository['listContributions']>>
  obligations: LocalObligation[]
  settlements: Awaited<ReturnType<LocalFinanceRepository['listSettlements']>>
  dismissals: Awaited<ReturnType<LocalFinanceRepository['listDismissals']>>
}

export function FinanceToolsPage() {
  const { pathname } = useLocation()
  return pathname.startsWith('/demo/')
    ? <DemoFinanceNotice />
    : <PrivateFinanceTools />
}

function PrivateFinanceTools() {
  const { pathname } = useLocation()
  const { uid } = useAuth()
  const { language } = useLanguage()
  const businessData = useLocalBusinessData()
  const business = businessData.business
  const repository = useMemo(
    () => uid && business ? new LocalFinanceRepository(uid, business.id) : null,
    [business, uid],
  )
  const records = useLiveQuery(async (): Promise<FinanceData | null> => {
    if (!repository) return null
    const [budgets, goals, contributions, obligations, settlements, dismissals] = await Promise.all([
      repository.listBudgets(),
      repository.listGoals(),
      repository.listContributions(),
      repository.listObligations(),
      repository.listSettlements(),
      repository.listDismissals(),
    ])
    return { budgets, goals, contributions, obligations, settlements, dismissals }
  }, [repository])
  const [now, setNow] = useState<Date | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'budget' | 'goal' | 'obligation'; id: string } | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const french = language === 'fr'
  const slug = pathname.split('/').filter(Boolean).at(-1) ?? 'budgets'

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 0)
    return () => window.clearTimeout(timer)
  }, [])

  async function perform(operation: () => Promise<void>, successMessage: string): Promise<boolean> {
    setError('')
    setNotice('')
    setIsSaving(true)
    try {
      await operation()
      setNotice(successMessage)
      return true
    } catch (caught) {
      setError(caught instanceof Error
        ? caught.message
        : (french ? 'Impossible d’enregistrer les données locales.' : 'Could not save local data.'))
      return false
    } finally {
      setIsSaving(false)
    }
  }

  if (businessData.loading) {
    return (
      <div className="grid min-h-56 place-items-center">
        <LoaderCircle aria-label={french ? 'Chargement' : 'Loading'} className="animate-spin text-primary" size={24} />
      </div>
    )
  }
  if (!business || !repository || !now) {
    return <Card className="p-5 text-sm text-muted-foreground">{french ? 'Créez ou sélectionnez une entreprise pour utiliser ces outils.' : 'Create or select a business to use these tools.'}</Card>
  }
  if (!records) {
    return (
      <div className="grid min-h-56 place-items-center">
        <LoaderCircle aria-label={french ? 'Chargement' : 'Loading'} className="animate-spin text-primary" size={24} />
      </div>
    )
  }
  const activeRepository = repository

  const categoryChoices = [...new Set(records.budgets.map(({ category }) => category)
    .concat(businessData.transactions.map(({ category }) => category)))].sort()
  const currencyChoices = [...new Set([business.currency, ...businessData.transactions.map(({ currency }) => currency)])]
  const copy = {
    budgets: {
      title: french ? 'Budgets mensuels' : 'Monthly budgets',
      description: french ? 'Définissez des limites par catégorie. Les totaux utilisent uniquement les dépenses locales de la devise sélectionnée.' : 'Set category limits using only local expenses in the selected currency.',
      add: french ? 'Créer un budget' : 'Create budget',
      empty: french ? 'Aucun budget enregistré.' : 'No budgets recorded.',
      spent: french ? 'Dépensé ce mois' : 'Spent this month',
      limit: french ? 'Limite mensuelle' : 'Monthly limit',
      category: french ? 'Catégorie' : 'Category',
      all: french ? 'Toutes les catégories' : 'All categories',
      threshold: french ? 'Seuil d’alerte (%)' : 'Alert threshold (%)',
      usage: french ? 'Utilisation' : 'Usage',
      name: french ? 'Nom du budget' : 'Budget name',
      amount: french ? 'Limite' : 'Monthly limit',
      create: french ? 'Ajouter le budget' : 'Add budget',
      created: french ? 'Budget créé.' : 'Budget created.',
      deleted: french ? 'Budget supprimé.' : 'Budget deleted.',
    },
    goals: {
      title: french ? 'Objectifs d’épargne' : 'Savings goals',
      description: french ? 'Enregistrez des objectifs et ajoutez des contributions locales sans convertir les devises.' : 'Track targets and add local contributions without converting currencies.',
      add: french ? 'Créer un objectif' : 'Create goal',
      empty: french ? 'Aucun objectif enregistré.' : 'No savings goals recorded.',
      name: french ? 'Nom de l’objectif' : 'Goal name',
      target: french ? 'Montant cible' : 'Target amount',
      due: french ? 'Date cible (facultative)' : 'Target date (optional)',
      contribute: french ? 'Ajouter une contribution' : 'Add contribution',
      amount: french ? 'Montant' : 'Amount',
      addContribution: french ? 'Enregistrer la contribution' : 'Record contribution',
      saved: french ? 'Épargné' : 'Saved',
      targetLabel: french ? 'Cible' : 'Target',
      created: french ? 'Objectif créé.' : 'Goal created.',
      contributed: french ? 'Contribution enregistrée.' : 'Contribution recorded.',
      deleted: french ? 'Objectif supprimé.' : 'Goal deleted.',
      dueLabel: french ? 'Échéance' : 'Due',
      history: french ? 'Les objectifs avec contributions ne peuvent pas être supprimés afin de préserver l’historique.' : 'Goals with contributions cannot be deleted, preserving their history.',
    },
    debts: {
      title: french ? 'Créances et dettes' : 'Receivables and payables',
      description: french ? 'Suivez les montants à recevoir ou à payer et leurs règlements partiels, localement.' : 'Track money owed to or by the business and record partial settlements locally.',
      add: french ? 'Ajouter un élément' : 'Add an item',
      empty: french ? 'Aucune créance ni dette enregistrée.' : 'No receivables or payables recorded.',
      direction: french ? 'Type' : 'Direction',
      receivable: french ? 'À recevoir' : 'Receivable',
      payable: french ? 'À payer' : 'Payable',
      party: french ? 'Personne ou entreprise' : 'Person or business',
      detail: french ? 'Description' : 'Description',
      amount: french ? 'Montant initial' : 'Original amount',
      due: french ? 'Échéance' : 'Due date',
      create: french ? 'Enregistrer' : 'Save item',
      remaining: french ? 'Solde restant' : 'Remaining balance',
      settle: french ? 'Ajouter un règlement' : 'Record a settlement',
      settleAmount: french ? 'Montant du règlement' : 'Settlement amount',
      settlementCreated: french ? 'Règlement enregistré.' : 'Settlement recorded.',
      created: french ? 'Élément enregistré.' : 'Item recorded.',
      deleted: french ? 'Élément supprimé.' : 'Item deleted.',
    },
    notifications: {
      title: french ? 'Rappels locaux' : 'Local reminders',
      description: french ? 'Alertes dans l’application calculées depuis vos budgets, objectifs et échéances. Aucun push ni message cloud n’est envoyé.' : 'In-app reminders derived from budgets, goals, and due dates. No push or cloud message is sent.',
      empty: french ? 'Aucun rappel à afficher.' : 'No reminders to show.',
      dismiss: french ? 'Ignorer' : 'Dismiss',
      dismissed: french ? 'Rappel ignoré.' : 'Reminder dismissed.',
    },
    delete: french ? 'Supprimer' : 'Delete',
    confirmDelete: french ? 'Confirmer la suppression ?' : 'Confirm deletion?',
    deleteDescription: french ? 'Cette opération modifie uniquement les données locales de cette entreprise.' : 'This only changes local data for this business.',
    confirm: french ? 'Supprimer' : 'Delete',
    cancel: french ? 'Annuler' : 'Cancel',
    allTime: french ? 'Mois courant, selon le fuseau de l’entreprise.' : 'Current month, using the business timezone.',
    invalidDate: french ? 'Saisissez une date valide.' : 'Enter a valid date.',
  }
  const labels = slug === 'goals' ? copy.goals
    : slug === 'debts' ? copy.debts
      : slug === 'notifications' ? copy.notifications
        : copy.budgets
  const notifications = now
    ? deriveLocalReminders(
        {
          ...records,
          transactions: businessData.transactions,
        },
        { ownerId: business.ownerId, businessId: business.id },
        business.timezone,
        now,
        language,
      )
    : []

  async function confirmDelete() {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    await perform(async () => {
      if (target.kind === 'budget') await activeRepository.removeBudget(target.id)
      else if (target.kind === 'goal') await activeRepository.removeGoal(target.id)
      else await activeRepository.removeObligation(target.id)
    }, target.kind === 'budget' ? copy.budgets.deleted : target.kind === 'goal' ? copy.goals.deleted : copy.debts.deleted)
  }

  return (
    <>
      <PageMeta description={labels.description} title={labels.title} />
      <PageHeader description={labels.description} eyebrow={french ? 'Stockage local' : 'Local storage'} title={labels.title} />
      <p className="mb-4 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">{copy.allTime}</p>
      {slug === 'budgets' && (
        <BudgetFeature
          budgets={records.budgets}
          categories={categoryChoices}
          currencyChoices={currencyChoices}
          language={language}
          onCreate={(input) => perform(() => activeRepository.createBudget(input).then(() => undefined), copy.budgets.created)}
          onDelete={(id) => setDeleteTarget({ kind: 'budget', id })}
          saving={isSaving}
          transactions={businessData.transactions}
          business={business}
          now={now}
          labels={copy.budgets}
        />
      )}
      {slug === 'goals' && (
        <GoalsFeature
          contributions={records.contributions}
          goals={records.goals}
          business={business}
          language={language}
          onCreate={(input) => perform(() => activeRepository.createGoal(input).then(() => undefined), copy.goals.created)}
          onContribute={(id, input) => perform(() => activeRepository.contribute(id, input).then(() => undefined), copy.goals.contributed)}
          onDelete={(id) => setDeleteTarget({ kind: 'goal', id })}
          saving={isSaving}
          labels={copy.goals}
        />
      )}
      {slug === 'debts' && (
        <ObligationsFeature
          obligations={records.obligations}
          settlements={records.settlements}
          business={business}
          language={language}
          onCreate={(input) => perform(() => activeRepository.createObligation(input).then(() => undefined), copy.debts.created)}
          onSettle={(id, input) => perform(() => activeRepository.settle(id, input).then(() => undefined), copy.debts.settlementCreated)}
          onDelete={(id) => setDeleteTarget({ kind: 'obligation', id })}
          saving={isSaving}
          labels={copy.debts}
        />
      )}
      {slug === 'notifications' && (
        <RemindersFeature
          reminders={notifications}
          onDismiss={(id) => perform(() => activeRepository.dismissNotification(id), copy.notifications.dismissed)}
          labels={copy.notifications}
        />
      )}
      {error && <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{error}</p>}
      {notice && <p className="mt-4 rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-foreground" role="status">{notice}</p>}
      <Dialog
        description={copy.deleteDescription}
        onClose={() => setDeleteTarget(null)}
        open={Boolean(deleteTarget)}
        title={copy.confirmDelete}
        alert
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDeleteTarget(null)} variant="outline">{copy.cancel}</Button>
          <Button disabled={isSaving} onClick={() => void confirmDelete()} variant="danger">{copy.confirm}</Button>
        </div>
      </Dialog>
    </>
  )
}

function BudgetFeature({
  budgets,
  categories,
  currencyChoices,
  language,
  onCreate,
  onDelete,
  saving,
  transactions,
  business,
  now,
  labels,
}: {
  budgets: LocalBudget[]
  categories: string[]
  currencyChoices: Currency[]
  language: 'en' | 'fr'
  onCreate: (input: Pick<LocalBudget, 'name' | 'category' | 'currency' | 'monthlyLimitMinor' | 'alertThresholdPercent'>) => Promise<boolean>
  onDelete: (id: string) => void
  saving: boolean
  transactions: LocalTransaction[]
  business: { timezone: string }
  now: Date
  labels: Record<string, string>
}) {
  const [currency, setCurrency] = useState<Currency>(currencyChoices[0] ?? 'MAD')
  const [category, setCategory] = useState('all')
  const [limit, setLimit] = useState('')
  const [name, setName] = useState('')
  const [threshold, setThreshold] = useState('80')
  const [formError, setFormError] = useState('')
  const currentMonth = getDateWindow('current-month', now, business.timezone)
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(18rem,0.7fr)_minmax(0,1.3fr)]">
      <Card className="p-5">
        <h2 className="font-bold text-foreground">{labels.add}</h2>
        <form className="mt-4 space-y-3" onSubmit={(event) => {
          event.preventDefault()
          setFormError('')
          try {
            const amountMinor = amountToMinor(Number(limit), currency)
            void onCreate({
              name: name.trim() || `Budget · ${category === 'all' ? 'all' : category}`,
              category,
              currency,
              monthlyLimitMinor: amountMinor,
              alertThresholdPercent: Number(threshold),
            }).then((success) => {
              if (success) { setName(''); setLimit('') }
            })
          } catch (caught) {
            setFormError(caught instanceof Error ? caught.message : 'Invalid amount.')
          }
        }}>
          <Field label={labels.name} onChange={setName} required value={name} />
          <label className="block text-xs font-semibold text-foreground">
            {labels.category}
            <select className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" onChange={(event) => setCategory(event.target.value)} value={category}>
              <option value="all">{labels.all}</option>
              {categories.filter((item) => item !== 'all').map((item) => <option key={item} value={item}>{getTransactionCategoryLabel(item, language)}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-foreground">
            {labels.amount}
            <input className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" min="0.01" onChange={(event) => setLimit(event.target.value)} required step={amountStep(currency)} type="number" value={limit} />
          </label>
          <CurrencyField currency={currency} currencies={currencyChoices} onChange={setCurrency} />
          <label className="block text-xs font-semibold text-foreground">
            {labels.threshold}
            <input className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" max="100" min="1" onChange={(event) => setThreshold(event.target.value)} required type="number" value={threshold} />
          </label>
          {formError && <p className="text-xs text-destructive" role="alert">{formError}</p>}
          <Button className="w-full" disabled={saving} type="submit"><Plus aria-hidden="true" size={15} />{labels.create}</Button>
        </form>
      </Card>
      <div className="space-y-3">
        {!budgets.length && <Card className="p-5 text-sm text-muted-foreground">{labels.empty}</Card>}
        {budgets.map((budget) => {
          const spent = safeSum(transactions.filter((item) =>
            item.type === 'expense'
            && item.ownerId === budget.ownerId
            && item.businessId === budget.businessId
            && item.currency === budget.currency
            && (budget.category === 'all' || item.category === budget.category)
            && (!currentMonth || (item.transactionDate >= currentMonth.start && item.transactionDate <= currentMonth.end)),
          ).map(({ amountMinor }) => amountMinor))
          const percent = spent / budget.monthlyLimitMinor * 100
          return (
            <Card className="p-4" key={budget.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-foreground">{budget.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{getTransactionCategoryLabel(budget.category, language)} · {budget.currency}</p>
                </div>
                <Button aria-label={labels.delete} onClick={() => onDelete(budget.id)} size="sm" variant="ghost"><Trash2 aria-hidden="true" size={15} /></Button>
              </div>
              <div className="mt-4 flex justify-between gap-3 text-xs">
                <span className="text-muted-foreground">{labels.spent}: {formatMoney(spent, budget.currency, language)}</span>
                <span className="font-semibold text-foreground">{labels.limit}: {formatMoney(budget.monthlyLimitMinor, budget.currency, language)}</span>
              </div>
              <div aria-label={`${labels.usage}: ${Math.round(percent)}%`} className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={Math.min(100, percent)} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full rounded-full ${percent >= 100 ? 'bg-destructive' : percent >= budget.alertThresholdPercent ? 'bg-warning' : 'bg-secondary'}`} style={{ width: `${Math.min(100, percent)}%` }} />
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function GoalsFeature({
  business,
  contributions,
  goals,
  language,
  onCreate,
  onContribute,
  onDelete,
  saving,
  labels,
}: {
  business: { currency: Currency; timezone: string }
  contributions: FinanceData['contributions']
  goals: LocalSavingsGoal[]
  language: 'en' | 'fr'
  onCreate: (input: Pick<LocalSavingsGoal, 'name' | 'targetMinor' | 'currency' | 'dueDate'>) => Promise<boolean>
  onContribute: (id: string, input: { amountMinor: number; currency: Currency; contributionDate: string }) => Promise<boolean>
  onDelete: (id: string) => void
  saving: boolean
  labels: Record<string, string>
}) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const currency = business.currency
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(18rem,0.7fr)_minmax(0,1.3fr)]">
      <Card className="p-5">
        <h2 className="font-bold text-foreground">{labels.add}</h2>
        <form className="mt-4 space-y-3" onSubmit={(event) => {
          event.preventDefault()
          setFormError('')
          try {
            void onCreate({
              name,
              targetMinor: amountToMinor(Number(target), currency),
              currency,
              ...(dueDate ? { dueDate } : {}),
            }).then((success) => {
              if (success) { setName(''); setTarget(''); setDueDate('') }
            })
          } catch (caught) {
            setFormError(caught instanceof Error ? caught.message : 'Invalid amount.')
          }
        }}>
          <Field label={labels.name} onChange={setName} required value={name} />
          <Field label={labels.target} onChange={setTarget} required step={amountStep(currency)} type="number" value={target} />
          <Field label={labels.due} onChange={setDueDate} type="date" value={dueDate} />
          <p className="text-xs text-muted-foreground">{currency}</p>
          {formError && <p className="text-xs text-destructive" role="alert">{formError}</p>}
          <Button className="w-full" disabled={saving} type="submit"><Plus aria-hidden="true" size={15} />{labels.add}</Button>
        </form>
      </Card>
      <div className="space-y-3">
        {!goals.length && <Card className="p-5 text-sm text-muted-foreground">{labels.empty}</Card>}
        {goals.map((goal) => {
          const saved = safeSum(contributions.filter((item) =>
            item.goalId === goal.id
            && item.ownerId === goal.ownerId
            && item.businessId === goal.businessId
            && item.currency === goal.currency,
          ).map(({ amountMinor }) => amountMinor))
          const percent = Math.min(100, saved / goal.targetMinor * 100)
          return (
            <Card className="p-4" key={goal.id}>
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="text-sm font-bold text-foreground">{goal.name}</h3><p className="mt-1 text-xs text-muted-foreground">{goal.currency}{goal.dueDate ? ` · ${labels.dueLabel}: ${goal.dueDate}` : ''}</p></div>
                {!contributions.some(({ goalId }) => goalId === goal.id) && <Button aria-label={labels.delete} onClick={() => onDelete(goal.id)} size="sm" variant="ghost"><Trash2 aria-hidden="true" size={15} /></Button>}
              </div>
              <div className="mt-3 flex justify-between gap-3 text-xs">
                <span>{labels.saved}: {formatMoney(saved, goal.currency, language)}</span>
                <span>{labels.targetLabel}: {formatMoney(goal.targetMinor, goal.currency, language)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-secondary" style={{ width: `${percent}%` }} /></div>
              <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(event) => {
                event.preventDefault()
                setFormError('')
                try {
                  const amountMinor = amountToMinor(Number(amounts[goal.id]), goal.currency)
                  const contributionDate = formatDateOnly(new Date(), business.timezone)
                  void onContribute(goal.id, { amountMinor, currency: goal.currency, contributionDate })
                    .then((success) => {
                      if (success) setAmounts((current) => ({ ...current, [goal.id]: '' }))
                    })
                } catch (caught) {
                  setFormError(caught instanceof Error ? caught.message : 'Invalid amount.')
                }
              }}>
                <label className="min-w-40 flex-1 text-xs font-semibold text-foreground">
                  {labels.contribute}
                  <input className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" min="0.01" onChange={(event) => setAmounts((current) => ({ ...current, [goal.id]: event.target.value }))} required step={amountStep(goal.currency)} type="number" value={amounts[goal.id] ?? ''} />
                </label>
                <Button disabled={saving} size="sm" type="submit"><Target aria-hidden="true" size={14} />{labels.addContribution}</Button>
              </form>
              {formError && <p className="mt-2 text-xs text-destructive" role="alert">{formError}</p>}
            </Card>
          )
        })}
        <p className="text-xs leading-5 text-muted-foreground">{labels.history}</p>
      </div>
    </div>
  )
}

function ObligationsFeature({
  obligations,
  settlements,
  business,
  language,
  onCreate,
  onSettle,
  onDelete,
  saving,
  labels,
}: {
  business: { currency: Currency; timezone: string }
  obligations: LocalObligation[]
  settlements: FinanceData['settlements']
  language: 'en' | 'fr'
  onCreate: (input: Pick<LocalObligation, 'direction' | 'counterparty' | 'description' | 'originalAmountMinor' | 'currency' | 'dueDate'>) => Promise<boolean>
  onSettle: (id: string, input: { amountMinor: number; currency: Currency; settlementDate: string }) => Promise<boolean>
  onDelete: (id: string) => void
  saving: boolean
  labels: Record<string, string>
}) {
  const [direction, setDirection] = useState<'receivable' | 'payable'>('receivable')
  const [party, setParty] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [settleAmounts, setSettleAmounts] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const currency = business.currency
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(18rem,0.7fr)_minmax(0,1.3fr)]">
      <Card className="p-5">
        <h2 className="font-bold text-foreground">{labels.add}</h2>
        <form className="mt-4 space-y-3" onSubmit={(event) => {
          event.preventDefault()
          setFormError('')
          try {
            void onCreate({
              direction,
              counterparty: party,
              description,
              originalAmountMinor: amountToMinor(Number(amount), currency),
              currency,
              dueDate,
            }).then((success) => {
              if (success) { setParty(''); setDescription(''); setAmount(''); setDueDate('') }
            })
          } catch (caught) {
            setFormError(caught instanceof Error ? caught.message : 'Invalid amount.')
          }
        }}>
          <label className="block text-xs font-semibold text-foreground">
            {labels.direction}
            <select className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" onChange={(event) => setDirection(event.target.value as 'receivable' | 'payable')} value={direction}>
              <option value="receivable">{labels.receivable}</option><option value="payable">{labels.payable}</option>
            </select>
          </label>
          <Field label={labels.party} onChange={setParty} required value={party} />
          <Field label={labels.detail} onChange={setDescription} required value={description} />
          <Field label={labels.amount} min="0.01" onChange={setAmount} required step={amountStep(currency)} type="number" value={amount} />
          <Field label={labels.due} onChange={setDueDate} required type="date" value={dueDate} />
          <p className="text-xs text-muted-foreground">{currency}</p>
          {formError && <p className="text-xs text-destructive" role="alert">{formError}</p>}
          <Button className="w-full" disabled={saving} type="submit"><Plus aria-hidden="true" size={15} />{labels.create}</Button>
        </form>
      </Card>
      <div className="space-y-3">
        {!obligations.length && <Card className="p-5 text-sm text-muted-foreground">{labels.empty}</Card>}
        {obligations.map((item) => {
          const settled = safeSum(settlements.filter((entry) =>
            entry.obligationId === item.id
            && entry.ownerId === item.ownerId
            && entry.businessId === item.businessId
            && entry.currency === item.currency,
          ).map(({ amountMinor }) => amountMinor))
          const remaining = item.originalAmountMinor - settled
          return (
            <Card className="p-4" key={item.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  {item.direction === 'receivable' ? <ArrowDownLeft aria-hidden="true" className="mt-0.5 text-secondary" size={17} /> : <ArrowUpRight aria-hidden="true" className="mt-0.5 text-warning" size={17} />}
                  <div><h3 className="text-sm font-bold text-foreground">{item.counterparty}</h3><p className="mt-1 text-xs text-muted-foreground">{item.description} · {item.dueDate}</p></div>
                </div>
                {!settled && <Button aria-label={labels.delete} onClick={() => onDelete(item.id)} size="sm" variant="ghost"><Trash2 aria-hidden="true" size={15} /></Button>}
              </div>
              <p className="mt-3 text-sm font-semibold text-foreground">{labels.remaining}: {formatMoney(remaining, item.currency, language)}</p>
              {remaining > 0 && (
                <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
                  event.preventDefault()
                  setFormError('')
                  try {
                    void onSettle(item.id, {
                      amountMinor: amountToMinor(Number(settleAmounts[item.id]), item.currency),
                      currency: item.currency,
                      settlementDate: formatDateOnly(new Date(), business.timezone),
                    }).then((success) => {
                      if (success) setSettleAmounts((current) => ({ ...current, [item.id]: '' }))
                    })
                  } catch (caught) {
                    setFormError(caught instanceof Error ? caught.message : 'Invalid amount.')
                  }
                }}>
                  <label className="min-w-36 flex-1 text-xs font-semibold text-foreground">
                    {labels.settleAmount}
                    <input className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" max={remaining} min="0.01" onChange={(event) => setSettleAmounts((current) => ({ ...current, [item.id]: event.target.value }))} required step={amountStep(item.currency)} type="number" value={settleAmounts[item.id] ?? ''} />
                  </label>
                  <Button disabled={saving} size="sm" type="submit"><CheckCircle2 aria-hidden="true" size={14} />{labels.settle}</Button>
                </form>
              )}
              {formError && <p className="mt-2 text-xs text-destructive" role="alert">{formError}</p>}
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function RemindersFeature({
  reminders,
  onDismiss,
  labels,
}: {
  reminders: LocalReminder[]
  onDismiss: (id: string) => Promise<boolean>
  labels: Record<string, string>
}) {
  return (
    <div className="space-y-3">
      {!reminders.length && <Card className="p-5 text-sm text-muted-foreground">{labels.empty}</Card>}
      {reminders.map((item) => (
        <Card className="flex items-start justify-between gap-3 p-4" key={item.id}>
          <div className="flex items-start gap-3">
            <Bell aria-hidden="true" className={item.severity === 'warning' ? 'mt-0.5 text-warning' : 'mt-0.5 text-primary'} size={17} />
            <div><h2 className="text-sm font-bold text-foreground">{item.title}</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.message}</p></div>
          </div>
          <Button onClick={() => void onDismiss(item.id)} size="sm" variant="outline">{labels.dismiss}</Button>
        </Card>
      ))}
    </div>
  )
}

function CurrencyField({
  currency,
  currencies,
  onChange,
}: {
  currency: Currency
  currencies: Currency[]
  onChange: (currency: Currency) => void
}) {
  const { language } = useLanguage()
  return (
    <label className="block text-xs font-semibold text-foreground">
      {language === 'fr' ? 'Devise' : 'Currency'}
      <select className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" onChange={(event) => onChange(event.target.value as Currency)} value={currency}>
        {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
  )
}

function Field({
  label,
  onChange,
  required = false,
  value,
  ...props
}: {
  label: string
  onChange: (value: string) => void
  required?: boolean
  value: string
  type?: string
  min?: string
  max?: string
  step?: string
}) {
  return (
    <label className="block text-xs font-semibold text-foreground">
      {label}
      <input className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" onChange={(event) => onChange(event.target.value)} required={required} value={value} {...props} />
    </label>
  )
}

function formatMoney(amountMinor: number, currency: Currency, language: 'en' | 'fr') {
  const digits = currency === 'XAF' || currency === 'XOF' ? 0 : 2
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / (10 ** digits))
}

function amountStep(currency: Currency): '1' | '0.01' {
  return currency === 'XAF' || currency === 'XOF' ? '1' : '0.01'
}

function safeSum(values: number[]) {
  const total = values.reduce((sum, value) => sum + value, 0)
  if (!Number.isSafeInteger(total)) throw new RangeError('The selected total exceeds the safe integer range.')
  return total
}

function DemoFinanceNotice() {
  const { language } = useLanguage()
  const title = language === 'fr' ? 'Outils financiers locaux' : 'Local finance tools'
  const description = language === 'fr'
    ? 'Ces outils concernent les données privées du compte et ne sont pas reliés au jeu de démonstration synthétique.'
    : 'These tools use private account data and are intentionally not connected to the synthetic demonstration dataset.'
  return (
    <>
      <PageMeta description={description} title={title} />
      <PageHeader description={description} eyebrow={language === 'fr' ? 'Séparation des données' : 'Data separation'} title={title} />
      <Card className="p-5 text-sm leading-6 text-muted-foreground">{description}</Card>
    </>
  )
}
