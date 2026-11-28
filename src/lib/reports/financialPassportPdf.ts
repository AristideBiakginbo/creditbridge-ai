import type { jsPDF } from 'jspdf'
import type {
  PassportBusiness,
  PassportMetrics,
  PassportRecord,
  ReadinessCheck,
} from '../finance/financialPassport.ts'
import type { Currency } from '../finance/currencies.ts'

export interface FinancialPassportPdfInput {
  business: PassportBusiness
  currency: Currency
  periodLabel: string
  metrics: PassportMetrics
  transactions: PassportRecord[]
  readiness: { completed: number; total: number; percent: number; checks: ReadinessCheck[] }
  checkLabels: Record<string, string>
  language: 'en' | 'fr'
  timeZone: string
  generatedAt: Date
  includeTransactions: boolean
  demo: boolean
  isScopeCurrent: () => boolean
}

interface AutoTableDocument extends jsPDF {
  lastAutoTable?: { finalY: number }
}

type PdfColor = [number, number, number]

const forest: PdfColor = [6, 78, 59]
const teal: PdfColor = [13, 148, 136]
const ink: PdfColor = [15, 23, 42]
const muted: PdfColor = [100, 116, 139]
const border: PdfColor = [226, 232, 240]
const pageWidth = 210
const pageHeight = 297
const pageMargin = 16

function formatMoney(
  amountMinor: number,
  currency: Currency,
  language: 'en' | 'fr',
): string {
  const fractionDigits = currency === 'XAF' || currency === 'XOF' ? 0 : 2
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-MA', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amountMinor / (10 ** fractionDigits))
}

function getFilename(name: string, generatedAt: Date): string {
  const safeName = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'Business'
  const month = `${generatedAt.getFullYear()}-${String(generatedAt.getMonth() + 1).padStart(2, '0')}`
  return `CreditBridge_Financial_Passport_${safeName}_${month}.pdf`
}

function drawSectionTitle(doc: jsPDF, title: string, y: number): number {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...forest)
  doc.text(title, pageMargin, y)
  doc.setDrawColor(...border)
  doc.line(pageMargin, y + 3, pageWidth - pageMargin, y + 3)
  return y + 11
}

function drawMetricCard(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
): void {
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(...border)
  doc.roundedRect(x, y, width, 25, 2, 2, 'FD')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...muted)
  doc.text(label, x + 3, y + 7)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...ink)
  const wrapped = doc.splitTextToSize(value, width - 6)
  doc.text(wrapped[0] ?? value, x + 3, y + 17)
}

function drawMonthlyChart(
  doc: jsPDF,
  metrics: PassportMetrics,
  currency: Currency,
  language: 'en' | 'fr',
  startY: number,
): void {
  const months = metrics.monthlyCashFlow.slice(-12)
  const label = language === 'fr' ? 'Flux de trésorerie mensuel enregistré' : 'Recorded monthly cash flow'
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...ink)
  doc.text(label, pageMargin, startY)
  if (months.length === 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...muted)
    doc.text(language === 'fr' ? 'Aucune donnée de flux à afficher.' : 'No cash-flow data to chart.', pageMargin, startY + 10)
    return
  }

  const chartY = startY + 8
  const chartHeight = 42
  const chartWidth = pageWidth - 2 * pageMargin
  const barGroupWidth = chartWidth / months.length
  const maxValue = Math.max(
    1,
    ...months.flatMap((item) => [item.incomeMinor, item.expenseMinor]),
  )
  doc.setDrawColor(...border)
  doc.line(pageMargin, chartY + chartHeight, pageWidth - pageMargin, chartY + chartHeight)
  months.forEach((item, index) => {
    const x = pageMargin + index * barGroupWidth + barGroupWidth * 0.16
    const barWidth = Math.max(1.2, barGroupWidth * 0.28)
    const incomeHeight = (item.incomeMinor / maxValue) * chartHeight
    const expenseHeight = (item.expenseMinor / maxValue) * chartHeight
    doc.setFillColor(...teal)
    doc.rect(x, chartY + chartHeight - incomeHeight, barWidth, incomeHeight, 'F')
    doc.setFillColor(217, 119, 6)
    doc.rect(x + barWidth + 0.8, chartY + chartHeight - expenseHeight, barWidth, expenseHeight, 'F')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6)
    doc.setTextColor(...muted)
    doc.text(item.month.slice(2), x, chartY + chartHeight + 5)
  })

  doc.setFontSize(7)
  doc.setTextColor(...teal)
  doc.text(`${language === 'fr' ? 'Revenus' : 'Income'} · ${currency}`, pageMargin, chartY + chartHeight + 12)
  doc.setTextColor(217, 119, 6)
  doc.text(`${language === 'fr' ? 'Dépenses' : 'Expenses'} · ${currency}`, pageMargin + 36, chartY + chartHeight + 12)
}

function drawExpenseCategoryChart(
  doc: jsPDF,
  metrics: PassportMetrics,
  currency: Currency,
  language: 'en' | 'fr',
  startY: number,
): number {
  const categories = metrics.categories
    .filter(({ type }) => type === 'expense')
    .slice(0, 8)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...ink)
  doc.text(language === 'fr' ? 'Principales catégories de dépenses' : 'Leading expense categories', pageMargin, startY)
  if (categories.length === 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...muted)
    doc.text(language === 'fr' ? 'Aucune dépense enregistrée.' : 'No recorded expenses.', pageMargin, startY + 8)
    return startY + 14
  }
  const maxAmount = Math.max(...categories.map(({ amountMinor }) => amountMinor), 1)
  const maxBarWidth = pageWidth - 2 * pageMargin - 60
  categories.forEach((item, index) => {
    const rowY = startY + 8 + index * 8
    const label = doc.splitTextToSize(item.category, 48)[0] ?? item.category
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...ink)
    doc.text(label, pageMargin, rowY + 4)
    doc.setFillColor(241, 245, 249)
    doc.roundedRect(pageMargin + 50, rowY, maxBarWidth, 4, 1, 1, 'F')
    doc.setFillColor(...teal)
    doc.roundedRect(pageMargin + 50, rowY, Math.max(0.5, (item.amountMinor / maxAmount) * maxBarWidth), 4, 1, 1, 'F')
    doc.setFontSize(6)
    doc.setTextColor(...muted)
    doc.text(
      formatMoney(item.amountMinor, currency, language),
      pageWidth - pageMargin,
      rowY + 4,
      { align: 'right' },
    )
  })
  return startY + 11 + categories.length * 8
}

function getReadinessSourceLabel(source: ReadinessCheck['source'], language: 'en' | 'fr'): string {
  if (source === 'user-reported') {
    return language === 'fr' ? 'Déclaré par l’utilisateur' : 'User reported'
  }
  return language === 'fr' ? 'Registres locaux' : 'Local records'
}

export async function generateFinancialPassportPdf(input: FinancialPassportPdfInput): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  if (!input.isScopeCurrent()) throw new Error('workspace-changed')

  const doc: AutoTableDocument = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const french = input.language === 'fr'
  const generationDate = new Intl.DateTimeFormat(french ? 'fr-FR' : 'en-MA', {
    dateStyle: 'medium',
    timeZone: input.timeZone,
  }).format(input.generatedAt)
  const reportStatement = french
    ? 'Ce rapport repose sur des registres financiers déclarés par l’utilisateur. Il ne constitue pas un état financier audité, un score de crédit, une approbation de crédit ni une garantie de financement.'
    : 'This report is based on self-reported financial records. It is not an audited financial statement, a credit score, a credit approval or a guarantee of financing.'

  doc.setFillColor(...forest)
  doc.rect(0, 0, pageWidth, 74, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(19)
  doc.text('CreditBridge AI', pageMargin, 22)
  doc.setFontSize(24)
  const title = french ? 'Passeport financier' : 'Financial Passport'
  doc.text(title, pageMargin, 39)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(french ? 'Registres locaux · rapport généré sur cet appareil' : 'Local records · generated on this device', pageMargin, 49)
  if (input.demo) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.text(french ? 'EXEMPLE FICTIF · DONNÉES SYNTHÉTIQUES' : 'FICTIONAL EXAMPLE · SYNTHETIC DATA', pageMargin, 63)
  }

  doc.setTextColor(...ink)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  const businessName = doc.splitTextToSize(input.business.name || (french ? 'Entreprise sans nom' : 'Unnamed business'), pageWidth - 2 * pageMargin)
  doc.text(businessName, pageMargin, 98)
  let coverY = 98 + businessName.length * 7 + 7
  const details = [
    [french ? 'Période' : 'Reporting period', input.periodLabel],
    [french ? 'Devise' : 'Currency', input.currency],
    [french ? 'Secteur' : 'Sector', input.business.sector || '—'],
    [french ? 'Pays' : 'Country', input.business.country || '—'],
    [french ? 'Généré le' : 'Generated on', generationDate],
  ]
  autoTable(doc, {
    startY: coverY,
    head: [[french ? 'Détail' : 'Detail', french ? 'Valeur' : 'Value']],
    body: details,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 3, textColor: ink },
    headStyles: { fillColor: forest, textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: pageMargin, right: pageMargin },
  })
  coverY = getLastAutoTableY(doc) + 12
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...muted)
  doc.text(doc.splitTextToSize(reportStatement, pageWidth - 2 * pageMargin), pageMargin, coverY)

  doc.addPage()
  let y = drawSectionTitle(doc, french ? 'Résumé financier' : 'Financial summary', 20)
  const cardGap = 4
  const cardWidth = (pageWidth - 2 * pageMargin - cardGap * 3) / 4
  const cards = [
    [french ? 'Revenus enregistrés' : 'Recorded income', formatMoney(input.metrics.incomeMinor, input.currency, input.language)],
    [french ? 'Dépenses enregistrées' : 'Recorded expenses', formatMoney(input.metrics.expenseMinor, input.currency, input.language)],
    [french ? 'Flux net enregistré' : 'Recorded net cash flow', formatMoney(input.metrics.netCashFlowMinor, input.currency, input.language)],
    [french ? 'Transactions' : 'Transactions', String(input.metrics.transactionCount)],
  ]
  cards.forEach(([label, value], index) => {
    drawMetricCard(doc, pageMargin + index * (cardWidth + cardGap), y, cardWidth, label ?? '', value ?? '')
  })
  y += 34
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...muted)
  doc.text(
    french
      ? 'Les moyennes sont calculées par transaction enregistrée de chaque type, et non par jour ni par mois.'
      : 'Averages are calculated per recorded transaction of each type, not per day or month.',
    pageMargin,
    y,
  )
  y += 8
  autoTable(doc, {
    startY: y,
    head: [[french ? 'Indicateur' : 'Indicator', french ? 'Valeur' : 'Value']],
    body: [
      [french ? 'Revenu moyen par transaction de revenu' : 'Average recorded income transaction', input.metrics.averageRecordedIncomeMinor === null ? '—' : formatMoney(input.metrics.averageRecordedIncomeMinor, input.currency, input.language)],
      [french ? 'Dépense moyenne par transaction de dépense' : 'Average recorded expense transaction', input.metrics.averageRecordedExpenseMinor === null ? '—' : formatMoney(input.metrics.averageRecordedExpenseMinor, input.currency, input.language)],
      [french ? 'Dépenses / revenus' : 'Expenses / income', input.metrics.expenseToIncomeRatio === null ? '—' : `${(input.metrics.expenseToIncomeRatio * 100).toFixed(1)}%`],
      [french ? 'Marge de flux net enregistré' : 'Recorded net cash-flow margin', input.metrics.netCashFlowMargin === null ? '—' : `${(input.metrics.netCashFlowMargin * 100).toFixed(1)}%`],
      [french ? 'Jours avec transactions enregistrées' : 'Days with recorded transactions', String(input.metrics.daysWithRecords)],
      [french ? 'Première / dernière date enregistrée' : 'Earliest / latest recorded date', `${input.metrics.earliestTransactionDate ?? '—'} / ${input.metrics.latestTransactionDate ?? '—'}`],
    ],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, textColor: ink },
    headStyles: { fillColor: forest, textColor: [255, 255, 255] },
    margin: { left: pageMargin, right: pageMargin },
  })
  y = getLastAutoTableY(doc) + 9
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...ink)
  doc.text(french ? 'Profil de l’entreprise' : 'Business profile', pageMargin, y)
  y += 3
  autoTable(doc, {
    startY: y,
    body: [
      [french ? 'Type d’activité' : 'Business type', input.business.businessType || '—'],
      [french ? 'Fuseau horaire' : 'Timezone', input.business.timezone],
      [french ? 'Objectifs configurés' : 'Configured goals', String(input.business.financialGoals?.length ?? 0)],
    ],
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: ink },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 70 } },
    margin: { left: pageMargin, right: pageMargin },
  })

  doc.addPage()
  y = drawSectionTitle(doc, french ? 'Évolution mensuelle' : 'Monthly evolution', 20)
  drawMonthlyChart(doc, input.metrics, input.currency, input.language, y)
  y += 73
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...ink)
  doc.text(french ? 'Détail mensuel' : 'Monthly detail', pageMargin, y)
  autoTable(doc, {
    startY: y + 4,
    head: [[french ? 'Mois' : 'Month', french ? 'Revenus' : 'Income', french ? 'Dépenses' : 'Expenses', french ? 'Flux net' : 'Net cash flow']],
    body: input.metrics.monthlyCashFlow.map((item) => [
      item.month,
      formatMoney(item.incomeMinor, input.currency, input.language),
      formatMoney(item.expenseMinor, input.currency, input.language),
      formatMoney(item.netCashFlowMinor, input.currency, input.language),
    ]),
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: ink, overflow: 'linebreak' },
    headStyles: { fillColor: forest, textColor: [255, 255, 255] },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    margin: { left: pageMargin, right: pageMargin },
  })

  doc.addPage()
  y = drawSectionTitle(doc, french ? 'Répartition par catégorie' : 'Category distribution', 20)
  autoTable(doc, {
    startY: y,
    head: [[french ? 'Type' : 'Type', french ? 'Catégorie' : 'Category', french ? 'Montant' : 'Amount']],
    body: input.metrics.categories.map((item) => [
      item.type === 'income' ? (french ? 'Revenu' : 'Income') : (french ? 'Dépense' : 'Expense'),
      item.category,
      formatMoney(item.amountMinor, input.currency, input.language),
    ]),
    theme: 'striped',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, textColor: ink, overflow: 'linebreak' },
    headStyles: { fillColor: forest, textColor: [255, 255, 255] },
    showHead: 'everyPage',
    margin: { left: pageMargin, right: pageMargin },
  })
  y = getLastAutoTableY(doc) + 10
  if (y > 215) {
    doc.addPage()
    y = drawSectionTitle(doc, french ? 'Répartition par catégorie' : 'Category distribution', 20)
  }
  y = drawExpenseCategoryChart(doc, input.metrics, input.currency, input.language, y)
  y += 6
  if (y > 220) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...forest)
  doc.text(french ? 'Documentation disponible' : 'Documentation readiness', pageMargin, y)
  autoTable(doc, {
    startY: y + 4,
    head: [[french ? 'Critère' : 'Criterion', french ? 'État' : 'Status', french ? 'Source' : 'Source']],
    body: [
      ...input.readiness.checks.map((check) => [
        input.checkLabels[check.id] ?? check.id,
        check.complete ? (french ? 'Complet' : 'Complete') : (french ? 'À compléter' : 'Needs attention'),
        getReadinessSourceLabel(check.source, input.language),
      ]),
      [
        french ? 'Complétude documentaire' : 'Documentation Completeness',
        `${input.readiness.completed}/${input.readiness.total} · ${input.readiness.percent}%`,
        french ? 'Critères à poids égal' : 'Equal-weight criteria',
      ],
    ],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: ink, overflow: 'linebreak' },
    headStyles: { fillColor: forest, textColor: [255, 255, 255] },
    showHead: 'everyPage',
    margin: { left: pageMargin, right: pageMargin },
  })

  if (input.includeTransactions) {
    doc.addPage()
    const appendixTitle = french ? 'Annexe · transactions enregistrées' : 'Appendix · recorded transactions'
    autoTable(doc, {
      startY: drawSectionTitle(doc, appendixTitle, 20),
      head: [[french ? 'Date' : 'Date', french ? 'Type' : 'Type', french ? 'Catégorie' : 'Category', french ? 'Description' : 'Description', french ? 'Montant' : 'Amount']],
      body: input.transactions.map((transaction) => [
        transaction.transactionDate,
        transaction.type === 'income' ? (french ? 'Revenu' : 'Income') : (french ? 'Dépense' : 'Expense'),
        transaction.category,
        transaction.description,
        formatMoney(transaction.amountMinor, input.currency, input.language),
      ]),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.8, textColor: ink, overflow: 'linebreak' },
      headStyles: { fillColor: forest, textColor: [255, 255, 255] },
      columnStyles: { 3: { cellWidth: 75 } },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      margin: { left: pageMargin, right: pageMargin, bottom: 18 },
    })
  }

  const methodTitle = french ? 'Méthodologie et limites' : 'Methodology and limitations'
  const method = french
    ? 'Les montants sont issus des transactions locales sélectionnées et présentés dans une seule devise, sans conversion. Les moyennes portent sur les transactions enregistrées de chaque type. Les jours sans transaction ne sont pas interprétés comme des jours sans activité. Le flux de trésorerie net enregistré correspond aux revenus moins les dépenses enregistrées et ne représente pas un bénéfice comptable. La préparation documentaire est une liste de contrôle, pas une évaluation de solvabilité.'
    : 'Amounts come from the selected local transactions and are shown in one currency without conversion. Averages use recorded transactions of each type. Days without a transaction are not treated as verified zero-activity days. Recorded net cash flow is recorded income less recorded expenses and is not accounting profit. Documentation readiness is a checklist, not a creditworthiness assessment.'
  doc.addPage()
  y = drawSectionTitle(doc, methodTitle, 20)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...ink)
  doc.text(doc.splitTextToSize(method, pageWidth - 2 * pageMargin), pageMargin, y)
  y += 38
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...forest)
  doc.text(doc.splitTextToSize(reportStatement, pageWidth - 2 * pageMargin), pageMargin, y)

  if (!input.isScopeCurrent()) throw new Error('workspace-changed')
  const totalPages = doc.getNumberOfPages()
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(...border)
    doc.line(pageMargin, pageHeight - 13, pageWidth - pageMargin, pageHeight - 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...muted)
    doc.text(
      input.demo
        ? (french ? 'Exemple fictif · données synthétiques' : 'Fictional example · synthetic data')
        : (french ? 'Rapport local · données autodéclarées' : 'Local report · self-reported data'),
      pageMargin,
      pageHeight - 8,
    )
    doc.text(`${page} / ${totalPages}`, pageWidth - pageMargin, pageHeight - 8, { align: 'right' })
  }
  doc.save(getFilename(input.business.name, input.generatedAt))
}

function getLastAutoTableY(doc: AutoTableDocument): number {
  const finalY = doc.lastAutoTable?.finalY
  if (typeof finalY !== 'number') {
    throw new Error('PDF table layout was not available.')
  }
  return finalY
}
