import { z } from 'zod'
import { currencies } from '../finance/currencies.ts'

const scopedIdentity = {
  id: z.string().min(1).max(256),
  ownerId: z.string().min(1).max(128),
  businessId: z.string().min(1).max(128),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  schemaVersion: z.literal(1),
}
const moneyAmount = z.number().int().positive().max(10_000_000_000)
const currency = z.enum(currencies)
const dateOnly = z.iso.date()

export const localBudgetSchema = z.object({
  ...scopedIdentity,
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(48),
  currency,
  monthlyLimitMinor: moneyAmount,
  alertThresholdPercent: z.number().int().min(1).max(100),
}).strict()

export const localSavingsGoalSchema = z.object({
  ...scopedIdentity,
  name: z.string().trim().min(2).max(80),
  targetMinor: moneyAmount,
  currency,
  dueDate: dateOnly.optional(),
}).strict()

export const localSavingsContributionSchema = z.object({
  id: z.string().min(1).max(256),
  ownerId: z.string().min(1).max(128),
  businessId: z.string().min(1).max(128),
  goalId: z.string().min(1).max(256),
  amountMinor: moneyAmount,
  currency,
  contributionDate: dateOnly,
  createdAt: z.number().int().nonnegative(),
  schemaVersion: z.literal(1),
}).strict()

export const localObligationSchema = z.object({
  ...scopedIdentity,
  direction: z.enum(['receivable', 'payable']),
  counterparty: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(140),
  originalAmountMinor: moneyAmount,
  currency,
  dueDate: dateOnly,
}).strict()

export const localSettlementSchema = z.object({
  id: z.string().min(1).max(256),
  ownerId: z.string().min(1).max(128),
  businessId: z.string().min(1).max(128),
  obligationId: z.string().min(1).max(256),
  amountMinor: moneyAmount,
  currency,
  settlementDate: dateOnly,
  createdAt: z.number().int().nonnegative(),
  schemaVersion: z.literal(1),
}).strict()

export const localNotificationDismissalSchema = z.object({
  id: z.string().min(1).max(512),
  ownerId: z.string().min(1).max(128),
  businessId: z.string().min(1).max(128),
  notificationId: z.string().min(1).max(160),
  dismissedAt: z.number().int().nonnegative(),
  schemaVersion: z.literal(1),
}).strict()

export type LocalBudget = z.infer<typeof localBudgetSchema>
export type LocalSavingsGoal = z.infer<typeof localSavingsGoalSchema>
export type LocalSavingsContribution = z.infer<typeof localSavingsContributionSchema>
export type LocalObligation = z.infer<typeof localObligationSchema>
export type LocalSettlement = z.infer<typeof localSettlementSchema>
export type LocalNotificationDismissal = z.infer<typeof localNotificationDismissalSchema>

export type LocalBudgetInput = Pick<LocalBudget, 'name' | 'category' | 'currency' | 'monthlyLimitMinor' | 'alertThresholdPercent'>
export type LocalSavingsGoalInput = Pick<LocalSavingsGoal, 'name' | 'targetMinor' | 'currency' | 'dueDate'>
export type LocalObligationInput = Pick<LocalObligation, 'direction' | 'counterparty' | 'description' | 'originalAmountMinor' | 'currency' | 'dueDate'>
