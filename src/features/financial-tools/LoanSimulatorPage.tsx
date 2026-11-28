import { LoanSimulatorWorkspace } from './LoanSimulatorWorkspace'
import { useLocalBusinessData } from './useLocalBusinessData'

export function LoanSimulatorPage() {
  const { business, transactions, loading, scopeId } = useLocalBusinessData()
  return (
    <LoanSimulatorWorkspace
      business={business}
      demo={false}
      key={scopeId}
      loading={loading}
      transactions={transactions}
    />
  )
}
