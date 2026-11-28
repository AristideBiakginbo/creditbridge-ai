import type { DemoTransaction } from './repository'
import type { PassportBusiness, PassportRecord } from '../lib/finance/financialPassport'

export const demoPassportOwnerId = 'synthetic-demo-owner'
export const demoPassportBusinessId = 'synthetic-kora-goods'

export const demoPassportBusiness: PassportBusiness = {
  id: demoPassportBusinessId,
  ownerId: demoPassportOwnerId,
  name: 'Kora Goods Studio',
  sector: 'Textiles and tailoring',
  businessType: 'Family business',
  country: 'Morocco',
  currency: 'MAD',
  timezone: 'Africa/Casablanca',
  financialGoals: ['Keep clearer daily records', 'Prepare business documentation'],
}

export function toDemoPassportRecord(transaction: DemoTransaction): PassportRecord {
  const fractionDigits = transaction.currency === 'XAF' || transaction.currency === 'XOF' ? 0 : 2
  const scaledAmount = transaction.amount * (10 ** fractionDigits)
  const amountMinor = Math.round(scaledAmount)
  if (
    !Number.isSafeInteger(amountMinor)
    || Math.abs(scaledAmount - amountMinor) > 1e-8
  ) {
    throw new RangeError('A synthetic transaction amount does not match its currency precision.')
  }
  return {
    id: transaction.id,
    ownerId: demoPassportOwnerId,
    businessId: demoPassportBusinessId,
    type: transaction.type,
    amountMinor,
    currency: transaction.currency,
    category: transaction.category,
    description: transaction.description,
    transactionDate: transaction.date,
  }
}
