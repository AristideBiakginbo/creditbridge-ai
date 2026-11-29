import { z } from 'zod'
import {
  creditBridgeDatabase,
  type CreditBridgeDatabase,
  type LocalBusiness,
} from '../db/database.ts'
import { currencies } from '../finance/currencies.ts'

export const LOCAL_BACKUP_SCHEMA_VERSION = 1
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024
export const MAX_BACKUP_RECORDS = 50_000

const recordId = z.string().trim().min(1).max(256)
const moneyMinor = z.number().int().positive().max(10_000_000_000)
const dateOnly = z.iso.date()
const timestamp = z.number().int().nonnegative()
const currency = z.enum(currencies)
const schemaVersion = z.literal(1)

const transactionBackupSchema = z.object({
  id: recordId,
  type: z.enum(['income', 'expense']),
  amountMinor: moneyMinor,
  currency,
  category: z.string().trim().min(2).max(48),
  description: z.string().trim().min(2).max(140),
  notes: z.string().trim().max(500).optional(),
  merchant: z.string().trim().max(120).optional(),
  receiptReference: z.string().trim().max(120).optional(),
  transactionDate: dateOnly,
  source: z.enum(['manual', 'ai']),
  createdAt: timestamp,
  updatedAt: timestamp,
  schemaVersion,
}).strict()

const budgetBackupSchema = z.object({
  id: recordId,
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(48),
  currency,
  monthlyLimitMinor: moneyMinor,
  alertThresholdPercent: z.number().int().min(1).max(100),
  createdAt: timestamp,
  updatedAt: timestamp,
  schemaVersion,
}).strict()

const goalBackupSchema = z.object({
  id: recordId,
  name: z.string().trim().min(2).max(80),
  targetMinor: moneyMinor,
  currency,
  dueDate: dateOnly.optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
  schemaVersion,
}).strict()

const contributionBackupSchema = z.object({
  id: recordId,
  goalId: recordId,
  amountMinor: moneyMinor,
  currency,
  contributionDate: dateOnly,
  createdAt: timestamp,
  schemaVersion,
}).strict()

const obligationBackupSchema = z.object({
  id: recordId,
  direction: z.enum(['receivable', 'payable']),
  counterparty: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(140),
  originalAmountMinor: moneyMinor,
  currency,
  dueDate: dateOnly,
  createdAt: timestamp,
  updatedAt: timestamp,
  schemaVersion,
}).strict()

const settlementBackupSchema = z.object({
  id: recordId,
  obligationId: recordId,
  amountMinor: moneyMinor,
  currency,
  settlementDate: dateOnly,
  createdAt: timestamp,
  schemaVersion,
}).strict()

const conversationBackupSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(4000),
}).strict()

const backupSchema = z.object({
  kind: z.literal('creditbridge-local-financial-backup'),
  schemaVersion: z.literal(LOCAL_BACKUP_SCHEMA_VERSION),
  generatedAt: z.iso.datetime(),
  business: z.object({
    name: z.string().trim().min(1).max(80),
    country: z.string().trim().min(1).max(80),
    currency,
  }).strict(),
  data: z.object({
    transactions: z.array(transactionBackupSchema).max(MAX_BACKUP_RECORDS),
    budgets: z.array(budgetBackupSchema).max(MAX_BACKUP_RECORDS),
    savingsGoals: z.array(goalBackupSchema).max(MAX_BACKUP_RECORDS),
    contributions: z.array(contributionBackupSchema).max(MAX_BACKUP_RECORDS),
    obligations: z.array(obligationBackupSchema).max(MAX_BACKUP_RECORDS),
    settlements: z.array(settlementBackupSchema).max(MAX_BACKUP_RECORDS),
  }).strict(),
  conversationHistory: z.array(conversationBackupSchema).max(100).optional(),
}).strict().superRefine((backup, context) => {
  for (const [name, records] of Object.entries(backup.data)) {
    const ids = records.map(({ id }) => id)
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        path: ['data', name],
        message: 'Duplicate record identifiers are not allowed inside a backup.',
      })
    }
  }

  const goalIds = new Set(backup.data.savingsGoals.map(({ id }) => id))
  for (const [index, contribution] of backup.data.contributions.entries()) {
    if (!goalIds.has(contribution.goalId)) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'contributions', index, 'goalId'],
        message: 'Contribution refers to a missing savings goal.',
      })
    }
  }
  const obligationIds = new Set(backup.data.obligations.map(({ id }) => id))
  for (const [index, settlement] of backup.data.settlements.entries()) {
    if (!obligationIds.has(settlement.obligationId)) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'settlements', index, 'obligationId'],
        message: 'Settlement refers to a missing receivable or payable.',
      })
    }
  }

  const goalsById = new Map(
    backup.data.savingsGoals.map((goal) => [goal.id, goal]),
  )
  for (const [index, contribution] of backup.data.contributions.entries()) {
    const goal = goalsById.get(contribution.goalId)
    if (goal && contribution.currency !== goal.currency) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'contributions', index, 'currency'],
        message: 'Contribution currency must match its savings goal.',
      })
    }
  }
  for (const goal of backup.data.savingsGoals) {
    const saved = backup.data.contributions
      .filter((contribution) =>
        contribution.goalId === goal.id
        && contribution.currency === goal.currency,
      )
      .reduce((total, contribution) => total + contribution.amountMinor, 0)
    if (!Number.isSafeInteger(saved) || saved > goal.targetMinor) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'contributions'],
        message: 'Savings contributions cannot exceed their goal target.',
      })
    }
  }

  const obligationsById = new Map(
    backup.data.obligations.map((obligation) => [obligation.id, obligation]),
  )
  for (const [index, settlement] of backup.data.settlements.entries()) {
    const obligation = obligationsById.get(settlement.obligationId)
    if (obligation && settlement.currency !== obligation.currency) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'settlements', index, 'currency'],
        message: 'Settlement currency must match its receivable or payable.',
      })
    }
  }
  for (const obligation of backup.data.obligations) {
    const settled = backup.data.settlements
      .filter((settlement) =>
        settlement.obligationId === obligation.id
        && settlement.currency === obligation.currency,
      )
      .reduce((total, settlement) => total + settlement.amountMinor, 0)
    if (!Number.isSafeInteger(settled) || settled > obligation.originalAmountMinor) {
      context.addIssue({
        code: 'custom',
        path: ['data', 'settlements'],
        message: 'Settlements cannot exceed their original receivable or payable.',
      })
    }
  }

  const totalRecords = Object.values(backup.data).reduce((total, records) => total + records.length, 0)
  if (totalRecords > MAX_BACKUP_RECORDS) {
    context.addIssue({
      code: 'custom',
      path: ['data'],
      message: 'This backup contains too many records.',
    })
  }
})

export type LocalBackup = z.infer<typeof backupSchema>
export type LocalBackupConversation = z.infer<typeof conversationBackupSchema>

export interface BackupPreview {
  backup: LocalBackup
  counts: {
    transactions: number
    budgets: number
    savingsGoals: number
    contributions: number
    obligations: number
    settlements: number
    conversationMessages: number
  }
}

export interface RestoreResult {
  imported: number
  skippedDuplicates: number
}

function requireScopedBusiness(
  ownerId: string,
  business: LocalBusiness | null,
): asserts business is LocalBusiness {
  if (!ownerId || !business || business.ownerId !== ownerId) {
    throw new Error('A matching authenticated owner and active business are required.')
  }
}

export async function createLocalBackup(
  ownerId: string,
  business: LocalBusiness | null,
  conversationHistory: LocalBackupConversation[] = [],
  database: CreditBridgeDatabase = creditBridgeDatabase,
): Promise<LocalBackup> {
  requireScopedBusiness(ownerId, business)
  const [
    transactions,
    budgets,
    savingsGoals,
    contributions,
    obligations,
    settlements,
  ] = await Promise.all([
    database.transactions.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
    database.budgets.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
    database.savingsGoals.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
    database.savingsContributions.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
    database.obligations.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
    database.settlements.where('[ownerId+businessId]').equals([ownerId, business.id]).toArray(),
  ])

  const backup: LocalBackup = {
    kind: 'creditbridge-local-financial-backup',
    schemaVersion: LOCAL_BACKUP_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    business: {
      name: business.name,
      country: business.country,
      currency: business.currency,
    },
    data: {
      transactions: transactions
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, ...item }) => item),
      budgets: budgets
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, ...item }) => item),
      savingsGoals: savingsGoals
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, ...item }) => item),
      contributions: contributions
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, goalId, ...item }) => ({ goalId, ...item })),
      obligations: obligations
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, ...item }) => item),
      settlements: settlements
        .filter((item) => item.ownerId === ownerId && item.businessId === business.id)
        .map(({ ownerId: _ownerId, businessId: _businessId, obligationId, ...item }) => ({ obligationId, ...item })),
    },
    ...(conversationHistory.length ? { conversationHistory } : {}),
  }

  return backupSchema.parse(backup)
}

export function serializeLocalBackup(backup: LocalBackup): string {
  return JSON.stringify(backupSchema.parse(backup), null, 2)
}

export function downloadLocalBackup(backup: LocalBackup): void {
  const text = serializeLocalBackup(backup)
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `creditbridge-backup-${backup.generatedAt.slice(0, 10)}-${backup.schemaVersion}.json`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function parseLocalBackupText(text: string): LocalBackup {
  if (!text.trim()) throw new Error('Choose a non-empty JSON backup file.')
  if (new Blob([text]).size > MAX_BACKUP_BYTES) {
    throw new Error('This backup is too large to import safely.')
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('The selected file is not valid JSON.')
  }
  const result = backupSchema.safeParse(value)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new Error(issue?.message ?? 'The backup has an incompatible or malformed structure.')
  }
  return result.data
}

export function previewLocalBackup(backup: LocalBackup): BackupPreview {
  return {
    backup,
    counts: {
      transactions: backup.data.transactions.length,
      budgets: backup.data.budgets.length,
      savingsGoals: backup.data.savingsGoals.length,
      contributions: backup.data.contributions.length,
      obligations: backup.data.obligations.length,
      settlements: backup.data.settlements.length,
      conversationMessages: backup.conversationHistory?.length ?? 0,
    },
  }
}

async function verifyIdCollisions(
  database: CreditBridgeDatabase,
  ownerId: string,
  businessId: string,
  backup: LocalBackup,
): Promise<number> {
  const tables = [
    ['transactions', database.transactions, backup.data.transactions],
    ['budgets', database.budgets, backup.data.budgets],
    ['savingsGoals', database.savingsGoals, backup.data.savingsGoals],
    ['contributions', database.savingsContributions, backup.data.contributions],
    ['obligations', database.obligations, backup.data.obligations],
    ['settlements', database.settlements, backup.data.settlements],
  ] as const

  let duplicates = 0
  for (const [_name, table, records] of tables) {
    for (const record of records) {
      const existing = await table.get(record.id)
      if (existing) {
        if (
          'ownerId' in existing
          && 'businessId' in existing
          && existing.ownerId === ownerId
          && existing.businessId === businessId
        ) {
          duplicates += 1
        } else {
          throw new Error('The backup contains an identifier that belongs outside this account or business.')
        }
      }
    }
  }
  return duplicates
}

export async function restoreLocalBackup(
  ownerId: string,
  business: LocalBusiness | null,
  backup: LocalBackup,
  database: CreditBridgeDatabase = creditBridgeDatabase,
): Promise<RestoreResult> {
  requireScopedBusiness(ownerId, business)
  const parsed = backupSchema.parse(backup)

  return database.transaction(
    'rw',
    [
      database.transactions,
      database.budgets,
      database.savingsGoals,
      database.savingsContributions,
      database.obligations,
      database.settlements,
    ],
    async () => {
      const duplicateCount = await verifyIdCollisions(database, ownerId, business.id, parsed)

      for (const record of parsed.data.transactions) {
        if (await database.transactions.get(record.id)) continue
        await database.transactions.add({
          ...record,
          ownerId,
          businessId: business.id,
        })
      }
      for (const record of parsed.data.budgets) {
        if (await database.budgets.get(record.id)) continue
        await database.budgets.add({ ...record, ownerId, businessId: business.id })
      }
      for (const record of parsed.data.savingsGoals) {
        if (await database.savingsGoals.get(record.id)) continue
        await database.savingsGoals.add({ ...record, ownerId, businessId: business.id })
      }
      for (const record of parsed.data.contributions) {
        if (await database.savingsContributions.get(record.id)) continue
        await database.savingsContributions.add({ ...record, ownerId, businessId: business.id })
      }
      for (const record of parsed.data.obligations) {
        if (await database.obligations.get(record.id)) continue
        await database.obligations.add({ ...record, ownerId, businessId: business.id })
      }
      for (const record of parsed.data.settlements) {
        if (await database.settlements.get(record.id)) continue
        await database.settlements.add({ ...record, ownerId, businessId: business.id })
      }

      const imported =
        parsed.data.transactions.length
        + parsed.data.budgets.length
        + parsed.data.savingsGoals.length
        + parsed.data.contributions.length
        + parsed.data.obligations.length
        + parsed.data.settlements.length
        - duplicateCount
      return { imported: Math.max(0, imported), skippedDuplicates: duplicateCount }
    },
  )
}
