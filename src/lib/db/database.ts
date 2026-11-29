import Dexie, { type EntityTable } from 'dexie'
import type {
  LocalBudget,
  LocalNotificationDismissal,
  LocalObligation,
  LocalSavingsContribution,
  LocalSavingsGoal,
  LocalSettlement,
} from './financeSchema.ts'
import type { LocalTransaction, LocalTransactionBatch } from './schema.ts'

export interface LocalProfile {
  uid: string
  displayName: string
  email: string | null
  activeBusinessId: string | null
  onboardingCompleted: boolean
  updatedAt: number
  schemaVersion: 1
}

export interface LocalBusiness {
  id: string
  ownerId: string
  name: string
  sector: string
  businessType: 'sole-trader' | 'family-business' | 'small-team'
  country: string
  currency: 'MAD' | 'XAF' | 'XOF' | 'EUR' | 'USD'
  timezone: string
  financialGoals: string[]
  updatedAt: number
  schemaVersion: 1
}

export interface LocalPreference {
  id: string
  ownerId: string
  language: 'en' | 'fr'
  theme: 'system' | 'light' | 'dark'
  syncEnabled: false
  updatedAt: number
  schemaVersion: 1
}

export class CreditBridgeDatabase extends Dexie {
  profiles!: EntityTable<LocalProfile, 'uid'>
  businesses!: EntityTable<LocalBusiness, 'id'>
  transactions!: EntityTable<LocalTransaction, 'id'>
  batches!: EntityTable<LocalTransactionBatch, 'id'>
  preferences!: EntityTable<LocalPreference, 'id'>
  budgets!: EntityTable<LocalBudget, 'id'>
  savingsGoals!: EntityTable<LocalSavingsGoal, 'id'>
  savingsContributions!: EntityTable<LocalSavingsContribution, 'id'>
  obligations!: EntityTable<LocalObligation, 'id'>
  settlements!: EntityTable<LocalSettlement, 'id'>
  notificationDismissals!: EntityTable<LocalNotificationDismissal, 'id'>

  constructor(name = 'creditbridge-local-v1') {
    super(name)
    this.version(1).stores({
      profiles: 'uid, updatedAt',
      businesses: 'id, ownerId, updatedAt',
      transactions: 'id, ownerId, businessId, [ownerId+businessId], transactionDate, type, category, updatedAt, [ownerId+businessId+transactionDate]',
      preferences: 'id, ownerId, updatedAt',
    })
    this.version(2).stores({
      batches: 'id, ownerId, businessId, createdAt',
    })
    this.version(3).stores({
      budgets: 'id, ownerId, businessId, [ownerId+businessId], currency, category',
      savingsGoals: 'id, ownerId, businessId, [ownerId+businessId], currency, dueDate',
      savingsContributions: 'id, ownerId, businessId, [ownerId+businessId], goalId, contributionDate',
      obligations: 'id, ownerId, businessId, [ownerId+businessId], direction, dueDate',
      settlements: 'id, ownerId, businessId, [ownerId+businessId], obligationId, settlementDate',
      notificationDismissals: 'id, ownerId, businessId, [ownerId+businessId], notificationId',
    })
  }
}

export const creditBridgeDatabase = new CreditBridgeDatabase()
