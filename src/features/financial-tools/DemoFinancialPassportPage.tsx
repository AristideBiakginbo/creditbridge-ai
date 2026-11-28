import { useMemo } from 'react'
import { useDemoData } from '../../app/providers/useDemoData'
import { demoPassportBusiness, toDemoPassportRecord } from '../../demo/financialRecords'
import { FinancialPassportWorkspace } from './FinancialPassportWorkspace'

export function DemoFinancialPassportPage() {
  const { transactions } = useDemoData()
  const records = useMemo(() => transactions.map(toDemoPassportRecord), [transactions])
  return (
    <FinancialPassportWorkspace
      business={demoPassportBusiness}
      demo
      isScopeCurrent={() => true}
      key="synthetic-demo"
      loading={false}
      transactions={records}
    />
  )
}
