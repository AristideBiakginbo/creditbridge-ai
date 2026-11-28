import { useMemo } from 'react'
import { useDemoData } from '../../app/providers/useDemoData'
import { toDemoPassportRecord, demoPassportBusiness } from '../../demo/financialRecords'
import { LoanSimulatorWorkspace } from './LoanSimulatorWorkspace'

export function DemoLoanSimulatorPage() {
  const { transactions } = useDemoData()
  const records = useMemo(() => transactions.map(toDemoPassportRecord), [transactions])
  return (
    <LoanSimulatorWorkspace
      business={demoPassportBusiness}
      demo
      loading={false}
      transactions={records}
    />
  )
}
