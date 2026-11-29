import { creditBridgeDatabase, type CreditBridgeDatabase } from './database.ts'
import {
  localBudgetSchema,
  localNotificationDismissalSchema,
  localObligationSchema,
  localSavingsContributionSchema,
  localSavingsGoalSchema,
  localSettlementSchema,
  type LocalBudget,
  type LocalBudgetInput,
  type LocalNotificationDismissal,
  type LocalObligation,
  type LocalObligationInput,
  type LocalSavingsContribution,
  type LocalSavingsGoal,
  type LocalSavingsGoalInput,
  type LocalSettlement,
} from './financeSchema.ts'
import { createId } from './transactionRepository.ts'

function sumSafe(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0)
  if (!Number.isSafeInteger(total)) {
    throw new RangeError('The selected total exceeds the safe integer range.')
  }
  return total
}

export class LocalFinanceRepository {
  private readonly ownerId: string
  private readonly businessId: string
  private readonly database: CreditBridgeDatabase

  constructor(
    ownerId: string,
    businessId: string,
    database: CreditBridgeDatabase = creditBridgeDatabase,
  ) {
    if (!ownerId || !businessId) throw new Error('An authenticated account and business are required.')
    this.ownerId = ownerId
    this.businessId = businessId
    this.database = database
  }

  async listBudgets(): Promise<LocalBudget[]> {
    const records = await this.database.budgets.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localBudgetSchema.parse(record))
  }

  async createBudget(input: LocalBudgetInput): Promise<LocalBudget> {
    const now = Date.now()
    const record = localBudgetSchema.parse({
      ...input,
      id: createId(),
      ownerId: this.ownerId,
      businessId: this.businessId,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    })
    await this.database.transaction('rw', this.database.budgets, async () => {
      const current = await this.listBudgets()
      if (current.some((item) => item.currency === record.currency && item.category === record.category)) {
        throw new Error('A monthly budget already exists for this currency and category.')
      }
      await this.database.budgets.add(record)
    })
    return record
  }

  async updateBudget(id: string, input: LocalBudgetInput): Promise<LocalBudget> {
    const existing = await this.database.budgets.get(id)
    if (!existing || existing.ownerId !== this.ownerId || existing.businessId !== this.businessId) {
      throw new Error('That budget is not available in this workspace.')
    }
    const updated = localBudgetSchema.parse({ ...existing, ...input, updatedAt: Date.now() })
    await this.database.budgets.put(updated)
    return updated
  }

  async removeBudget(id: string): Promise<void> {
    await this.database.transaction('rw', this.database.budgets, async () => {
      const record = await this.database.budgets.get(id)
      if (!record || record.ownerId !== this.ownerId || record.businessId !== this.businessId) {
        throw new Error('That budget is not available in this workspace.')
      }
      await this.database.budgets.delete(id)
    })
  }

  async listGoals(): Promise<LocalSavingsGoal[]> {
    const records = await this.database.savingsGoals.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localSavingsGoalSchema.parse(record))
  }

  async createGoal(input: LocalSavingsGoalInput): Promise<LocalSavingsGoal> {
    const now = Date.now()
    const record = localSavingsGoalSchema.parse({
      ...input,
      id: createId(),
      ownerId: this.ownerId,
      businessId: this.businessId,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    })
    await this.database.savingsGoals.add(record)
    return record
  }

  async updateGoal(id: string, input: LocalSavingsGoalInput): Promise<LocalSavingsGoal> {
    const existing = await this.database.savingsGoals.get(id)
    if (!existing || existing.ownerId !== this.ownerId || existing.businessId !== this.businessId) {
      throw new Error('That savings goal is not available in this workspace.')
    }
    const updated = localSavingsGoalSchema.parse({ ...existing, ...input, updatedAt: Date.now() })
    await this.database.savingsGoals.put(updated)
    return updated
  }

  async listContributions(): Promise<LocalSavingsContribution[]> {
    const records = await this.database.savingsContributions.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localSavingsContributionSchema.parse(record))
  }

  async contribute(
    goalId: string,
    input: { amountMinor: number; currency: LocalSavingsGoal['currency']; contributionDate: string },
  ): Promise<LocalSavingsContribution> {
    return this.database.transaction(
      'rw',
      this.database.savingsGoals,
      this.database.savingsContributions,
      async () => {
        const goal = await this.database.savingsGoals.get(goalId)
        if (!goal || goal.ownerId !== this.ownerId || goal.businessId !== this.businessId) {
          throw new Error('That savings goal is not available in this workspace.')
        }
        if (input.currency !== goal.currency) {
          throw new Error('A savings contribution must use the goal currency.')
        }
        const existing = await this.database.savingsContributions
          .where('goalId').equals(goalId).toArray()
        const scoped = existing.filter((item) =>
          item.ownerId === this.ownerId && item.businessId === this.businessId,
        )
        sumSafe([...scoped.map(({ amountMinor }) => amountMinor), input.amountMinor])
        const record = localSavingsContributionSchema.parse({
          ...input,
          id: createId(),
          ownerId: this.ownerId,
          businessId: this.businessId,
          goalId,
          createdAt: Date.now(),
          schemaVersion: 1,
        })
        await this.database.savingsContributions.add(record)
        return record
      },
    )
  }

  async removeGoal(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      this.database.savingsGoals,
      this.database.savingsContributions,
      async () => {
        const goal = await this.database.savingsGoals.get(id)
        if (!goal || goal.ownerId !== this.ownerId || goal.businessId !== this.businessId) {
          throw new Error('That savings goal is not available in this workspace.')
        }
        const contributions = await this.database.savingsContributions.where('goalId').equals(id).toArray()
        if (contributions.some((item) => item.ownerId === this.ownerId && item.businessId === this.businessId)) {
          throw new Error('A goal with contributions cannot be deleted; preserve its financial history.')
        }
        await this.database.savingsGoals.delete(id)
      },
    )
  }

  async listObligations(): Promise<LocalObligation[]> {
    const records = await this.database.obligations.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localObligationSchema.parse(record))
  }

  async createObligation(input: LocalObligationInput): Promise<LocalObligation> {
    const now = Date.now()
    const record = localObligationSchema.parse({
      ...input,
      id: createId(),
      ownerId: this.ownerId,
      businessId: this.businessId,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    })
    await this.database.obligations.add(record)
    return record
  }

  async updateObligation(id: string, input: LocalObligationInput): Promise<LocalObligation> {
    const existing = await this.database.obligations.get(id)
    if (!existing || existing.ownerId !== this.ownerId || existing.businessId !== this.businessId) {
      throw new Error('That receivable or payable is not available in this workspace.')
    }
    const settlements = await this.database.settlements.where('obligationId').equals(id).toArray()
    if (settlements.some((item) => item.ownerId === this.ownerId && item.businessId === this.businessId)) {
      throw new Error('A settled record cannot be edited; preserve its payment history.')
    }
    const updated = localObligationSchema.parse({ ...existing, ...input, updatedAt: Date.now() })
    await this.database.obligations.put(updated)
    return updated
  }

  async listSettlements(): Promise<LocalSettlement[]> {
    const records = await this.database.settlements.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localSettlementSchema.parse(record))
  }

  async settle(
    obligationId: string,
    input: { amountMinor: number; currency: LocalObligation['currency']; settlementDate: string },
  ): Promise<LocalSettlement> {
    return this.database.transaction(
      'rw',
      this.database.obligations,
      this.database.settlements,
      async () => {
        const obligation = await this.database.obligations.get(obligationId)
        if (
          !obligation
          || obligation.ownerId !== this.ownerId
          || obligation.businessId !== this.businessId
        ) {
          throw new Error('That receivable or payable is not available in this workspace.')
        }
        if (input.currency !== obligation.currency) {
          throw new Error('A settlement must use the obligation currency.')
        }
        const existing = await this.database.settlements.where('obligationId')
          .equals(obligationId).toArray()
        const scoped = existing.filter((item) =>
          item.ownerId === this.ownerId && item.businessId === this.businessId,
        )
        const total = sumSafe([...scoped.map(({ amountMinor }) => amountMinor), input.amountMinor])
        if (total > obligation.originalAmountMinor) {
          throw new Error('The settlement cannot exceed the remaining amount.')
        }
        const record = localSettlementSchema.parse({
          ...input,
          id: createId(),
          ownerId: this.ownerId,
          businessId: this.businessId,
          obligationId,
          createdAt: Date.now(),
          schemaVersion: 1,
        })
        await this.database.settlements.add(record)
        return record
      },
    )
  }

  async removeObligation(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      this.database.obligations,
      this.database.settlements,
      async () => {
        const obligation = await this.database.obligations.get(id)
        if (
          !obligation
          || obligation.ownerId !== this.ownerId
          || obligation.businessId !== this.businessId
        ) {
          throw new Error('That receivable or payable is not available in this workspace.')
        }
        const settlements = await this.database.settlements.where('obligationId').equals(id).toArray()
        if (settlements.some((item) => item.ownerId === this.ownerId && item.businessId === this.businessId)) {
          throw new Error('A record with settlements cannot be deleted; preserve its payment history.')
        }
        await this.database.obligations.delete(id)
      },
    )
  }

  async listDismissals(): Promise<LocalNotificationDismissal[]> {
    const records = await this.database.notificationDismissals.where('[ownerId+businessId]')
      .equals([this.ownerId, this.businessId]).toArray()
    return records.map((record) => localNotificationDismissalSchema.parse(record))
  }

  async dismissNotification(notificationId: string): Promise<void> {
    const record = localNotificationDismissalSchema.parse({
      id: JSON.stringify([this.ownerId, this.businessId, notificationId]),
      ownerId: this.ownerId,
      businessId: this.businessId,
      notificationId,
      dismissedAt: Date.now(),
      schemaVersion: 1,
    })
    await this.database.notificationDismissals.put(record)
  }
}
