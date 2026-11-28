import { FinancialPassportWorkspace } from './FinancialPassportWorkspace'
import { useLocalBusinessData } from './useLocalBusinessData'

export function FinancialPassportPage() {
  const { business, transactions, loading, scopeId, isScopeCurrent } = useLocalBusinessData()
  return (
    <FinancialPassportWorkspace
      business={business}
      demo={false}
      isScopeCurrent={isScopeCurrent}
      key={scopeId}
      loading={loading}
      transactions={transactions}
    />
  )
}
