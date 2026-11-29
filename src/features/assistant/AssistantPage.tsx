import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowUpRight,
  Bot,
  Check,
  Clipboard,
  Cpu,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  Plus,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useLanguage } from '../../app/providers/useLanguage'
import { useDemoData } from '../../app/providers/useDemoData'
import { PageHeader } from '../../components/common/PageHeader'
import { PageMeta } from '../../components/common/PageMeta'
import { Dialog } from '../../components/common/Dialog'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useLocalBusinessData } from '../financial-tools/useLocalBusinessData'
import {
  getDeviceModelAvailability,
  type DeviceModelAvailability,
} from '../../lib/ai/capabilities'
import {
  askPrivateFinancialCoach,
  prepareOnDeviceModel,
  runCoachEducationScenario,
} from '../../lib/ai/hybridAI'
import { AIServiceError } from '../../lib/ai/errors'
import { getPlaygroundScenario, playgroundScenarios } from '../../lib/ai/scenarios'
import type { InferenceMetadata, InferenceMode } from '../../lib/ai/types'
import { buildPrivateCoachContext } from '../../lib/finance/coachContext'
import { demoPassportBusiness, toDemoPassportRecord } from '../../demo/financialRecords'
import { coachCopy } from './coachCopy'

type CoachMode = 'private' | 'education'
type MessageRole = 'user' | 'assistant'
type MessageStatus = 'pending' | 'complete' | 'error'

interface CoachMessage {
  id: string
  role: MessageRole
  text: string
  status: MessageStatus
  metadata?: InferenceMetadata
}

interface CoachConversation {
  id: string
  title: string
  mode: CoachMode
  updatedAt: number
  messages: CoachMessage[]
}

type CoachAction =
  | { kind: 'private'; question: string }
  | { kind: 'education'; scenarioId: string; requestedMode: InferenceMode }

type CoachText = { [Key in keyof typeof coachCopy.en]: string }

const inferenceModes: Array<{ value: InferenceMode; label: 'onlyDevice' | 'preferDevice' | 'preferCloud' | 'onlyCloud' }> = [
  { value: 'only_on_device', label: 'onlyDevice' },
  { value: 'prefer_on_device', label: 'preferDevice' },
  { value: 'prefer_in_cloud', label: 'preferCloud' },
  { value: 'only_in_cloud', label: 'onlyCloud' },
]

function messageId(): string {
  return crypto.randomUUID()
}

function diagnostic(stage: string, status: string, errorCode?: string) {
  if (!import.meta.env.DEV) return
  console.info('[Financial Coach]', {
    stage,
    status,
    ...(errorCode ? { errorCode } : {}),
  })
}

function errorText(error: unknown, copy: CoachText): string {
  if (error instanceof AIServiceError) {
    if (error.details.category === 'privacy') return copy.privateRequestBlocked
    if (error.details.category === 'consent') return copy.error
    if (error.details.category === 'model') return copy.modelUnavailable
    if (error.details.category === 'network') return copy.error
  }
  return copy.error
}

export function AssistantPage() {
  const { pathname } = useLocation()
  return pathname.startsWith('/demo/')
    ? <DemoCoachWorkspace />
    : <PrivateCoachWorkspace />
}

function PrivateCoachWorkspace() {
  const data = useLocalBusinessData()
  const { language } = useLanguage()
  const copy = coachCopy[language]
  if (data.loading) {
    return <CoachLoadingPage />
  }
  if (!data.business || !data.scopeId) {
    return <CoachUnavailablePage message={copy.notReady} />
  }
  return (
    <CoachWorkspace
      business={data.business}
      isScopeCurrent={data.isScopeCurrent}
      language={language}
      scopeId={data.scopeId}
      transactions={data.transactions}
    />
  )
}

function DemoCoachWorkspace() {
  const { transactions } = useDemoData()
  const { language } = useLanguage()
  const records = useMemo(
    () => transactions.map(toDemoPassportRecord),
    [transactions],
  )
  return (
    <CoachWorkspace
      business={demoPassportBusiness}
      demo
      isScopeCurrent={() => true}
      language={language}
      scopeId={`${demoPassportBusiness.ownerId}:${demoPassportBusiness.id}`}
      transactions={records}
    />
  )
}

function CoachLoadingPage() {
  const { language } = useLanguage()
  return (
    <div className="grid min-h-64 place-items-center text-center">
      <div>
        <LoaderCircle aria-hidden="true" className="mx-auto animate-spin text-primary" size={26} />
        <p className="mt-3 text-sm text-muted-foreground">
          {language === 'fr' ? 'Chargement des données locales…' : 'Loading local business data…'}
        </p>
      </div>
    </div>
  )
}

function CoachUnavailablePage({ message }: { message: string }) {
  const { language, t } = useLanguage()
  return (
    <>
      <PageMeta
        description={message}
        title={t('nav.assistant')}
      />
      <PageHeader
        description={language === 'fr' ? 'Les données professionnelles sont traitées localement.' : 'Business data is processed locally.'}
        eyebrow={language === 'fr' ? 'Coach financier' : 'Financial coach'}
        title={coachCopy[language].title}
      />
      <Card className="p-5 text-sm text-muted-foreground">{message}</Card>
    </>
  )
}

function CoachWorkspace({
  business,
  demo = false,
  isScopeCurrent,
  language,
  scopeId,
  transactions,
}: {
  business: Parameters<typeof buildPrivateCoachContext>[1]
  demo?: boolean
  isScopeCurrent: () => boolean
  language: 'en' | 'fr'
  scopeId: string
  transactions: Parameters<typeof buildPrivateCoachContext>[0]
}) {
  const copy = coachCopy[language]
  const [mode, setMode] = useState<CoachMode>('private')
  const [privateQuestion, setPrivateQuestion] = useState('')
  const [requestedMode, setRequestedMode] = useState<InferenceMode>(
    'only_on_device',
  )
  const [selectedScenarioId, setSelectedScenarioId] = useState('')
  const [conversations, setConversations] = useState<CoachConversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [pendingConsent, setPendingConsent] = useState<string | null>(null)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [isPreparing, setIsPreparing] = useState(false)
  const [deviceStatus, setDeviceStatus] = useState<DeviceModelAvailability['status']>('unknown')
  const [statusMessage, setStatusMessage] = useState('')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [contextPreview, setContextPreview] = useState('')
  const requestId = useRef(0)
  const abortController = useRef<AbortController | null>(null)
  const lastAction = useRef<CoachAction | null>(null)
  const activeScope = useRef(scopeId)
  const scenarios = useMemo(
    () => playgroundScenarios.filter((scenario) =>
      scenario.kind === 'education' && scenario.language === language,
    ),
    [language],
  )
  const selectedScenario = scenarios.find(({ id }) => id === selectedScenarioId)
    ?? scenarios[0]
  const activeConversation = conversations.find(({ id }) => id === activeConversationId)
  const cloudMayBeUsed = requestedMode !== 'only_on_device'

  useEffect(() => {
    activeScope.current = scopeId
    requestId.current += 1
    abortController.current?.abort()
    abortController.current = null
    setIsRunning(false)
    setPendingConsent(null)
    setConversations([])
    setActiveConversationId(null)
    lastAction.current = null
  }, [scopeId])

  useEffect(() => () => {
    requestId.current += 1
    abortController.current?.abort()
  }, [])

  useEffect(() => {
    let active = true
    setDeviceStatus('unknown')
    void getDeviceModelAvailability(language, 'text').then((result) => {
      if (active) setDeviceStatus(result.status)
    })
    return () => { active = false }
  }, [language])

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [])

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      try {
        const summary = buildPrivateCoachContext(transactions, business, language, new Date())
        if (active) setContextPreview(summary)
      } catch {
        if (active) setContextPreview('')
      }
    }, 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [business, language, transactions])

  const updateConversation = useCallback(
    (conversationId: string, updater: (conversation: CoachConversation) => CoachConversation) => {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId ? updater(conversation) : conversation,
        ),
      )
    },
    [],
  )

  function ensureConversation(nextMode: CoachMode, title: string): string {
    if (activeConversation?.mode === nextMode) return activeConversation.id
    const id = messageId()
    setConversations((current) => [
      { id, title, mode: nextMode, updatedAt: Date.now(), messages: [] },
      ...current,
    ].slice(0, 20))
    setActiveConversationId(id)
    return id
  }

  function switchMode(nextMode: CoachMode) {
    if (isRunning) return
    requestId.current += 1
    abortController.current?.abort()
    abortController.current = null
    setMode(nextMode)
    setPendingConsent(null)
    setStatusMessage('')
    setPrivateQuestion('')
    lastAction.current = null
  }

  function addRequestMessages(
    conversationId: string,
    title: string,
    question: string,
  ): string {
    const responseId = messageId()
    const userMessage: CoachMessage = {
      id: messageId(),
      role: 'user',
      text: question,
      status: 'complete',
    }
    const responseMessage: CoachMessage = {
      id: responseId,
      role: 'assistant',
      text: '',
      status: 'pending',
    }
    setConversations((current) => {
      const found = current.some(({ id }) => id === conversationId)
      if (!found) {
        return [
          {
            id: conversationId,
            title,
            mode,
            updatedAt: Date.now(),
            messages: [userMessage, responseMessage],
          },
          ...current,
        ].slice(0, 20)
      }
      return current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              title: conversation.messages.length ? conversation.title : title,
              updatedAt: Date.now(),
              messages: [...conversation.messages, userMessage, responseMessage],
            }
          : conversation,
      )
    })
    setActiveConversationId(conversationId)
    return responseId
  }

  function updateResponse(
    conversationId: string,
    responseId: string,
    update: (message: CoachMessage) => CoachMessage,
  ) {
    updateConversation(conversationId, (conversation) => ({
      ...conversation,
      updatedAt: Date.now(),
      messages: conversation.messages.map((message) =>
        message.id === responseId ? update(message) : message,
      ),
    }))
  }

  async function submitPrivate(question: string) {
    const trimmed = question.trim()
    if (!trimmed) {
      setStatusMessage(copy.emptyQuestion)
      return
    }
    if (!isScopeCurrent() || activeScope.current !== scopeId) {
      setStatusMessage(copy.notReady)
      return
    }
    let context: string
    try {
      context = buildPrivateCoachContext(transactions, business, language, new Date())
    } catch {
      setStatusMessage(copy.error)
      diagnostic('context-build', 'failed', 'context_invalid')
      return
    }
    const conversationId = ensureConversation('private', trimmed.slice(0, 48))
    const responseId = addRequestMessages(conversationId, trimmed.slice(0, 48), trimmed)
    const history = activeConversation?.mode === 'private'
      ? activeConversation.messages
        .filter((message) => message.status === 'complete' && message.text)
        .map(({ role, text }) => ({ role, text }))
        .slice(-6)
      : []
    const currentRequestId = ++requestId.current
    const controller = new AbortController()
    abortController.current = controller
    lastAction.current = { kind: 'private', question: trimmed }
    setIsRunning(true)
    setStatusMessage('')
    setPrivateQuestion('')
    diagnostic('private-request', 'started')
    try {
      const response = await askPrivateFinancialCoach(
        trimmed,
        context,
        language,
        history,
        controller.signal,
      )
      if (
        currentRequestId !== requestId.current
        || controller.signal.aborted
        || activeScope.current !== scopeId
        || !isScopeCurrent()
      ) return
      if (response.kind !== 'text' || response.metadata.source !== 'on-device') {
        throw new AIServiceError({
          code: 'coach-source-unconfirmed',
          category: 'privacy',
          message: 'A completed on-device source could not be confirmed.',
        })
      }
      updateResponse(conversationId, responseId, (message) => ({
        ...message,
        text: response.text,
        status: 'complete',
        metadata: response.metadata,
      }))
      diagnostic('private-request', 'completed', 'on_device')
    } catch (error) {
      if (controller.signal.aborted || currentRequestId !== requestId.current) return
      updateResponse(conversationId, responseId, (message) => ({
        ...message,
        text: errorText(error, copy),
        status: 'error',
      }))
      setStatusMessage(errorText(error, copy))
      diagnostic(
        'private-request',
        'failed',
        error instanceof AIServiceError ? error.details.code : 'unknown_error',
      )
    } finally {
      if (currentRequestId === requestId.current) {
        abortController.current = null
        setIsRunning(false)
      }
    }
  }

  async function submitEducation(scenarioId: string, consent: boolean) {
    const scenario = getPlaygroundScenario(scenarioId)
    if (!scenario || scenario.kind !== 'education' || scenario.language !== language) {
      setStatusMessage(copy.noPrompt)
      return
    }
    const conversationId = ensureConversation('education', scenario.title)
    const responseId = addRequestMessages(conversationId, scenario.title, scenario.prompt)
    const educationHistory = requestedMode === 'only_on_device'
      && activeConversation?.mode === 'education'
      ? activeConversation.messages
        .filter((message) => message.status === 'complete' && message.text)
        .map(({ role, text }) => ({ role, text }))
        .slice(-6)
      : []
    const currentRequestId = ++requestId.current
    const controller = new AbortController()
    abortController.current = controller
    lastAction.current = {
      kind: 'education',
      scenarioId,
      requestedMode,
    }
    setIsRunning(true)
    setStatusMessage('')
    setPendingConsent(null)
    diagnostic('education-request', 'started')
    let streamedText = ''
    try {
      const response = await runCoachEducationScenario(
        scenarioId,
        requestedMode,
        consent,
        language,
        (chunk) => {
          if (
            currentRequestId !== requestId.current
            || controller.signal.aborted
            || activeScope.current !== scopeId
          ) return
          streamedText += chunk
          updateResponse(conversationId, responseId, (message) => ({
            ...message,
            text: streamedText,
          }))
        },
        controller.signal,
        educationHistory,
      )
      if (
        currentRequestId !== requestId.current
        || controller.signal.aborted
        || activeScope.current !== scopeId
      ) return
      if (response.kind !== 'text') throw new Error('Expected educational text response.')
      updateResponse(conversationId, responseId, (message) => ({
        ...message,
        text: response.text,
        status: 'complete',
        metadata: response.metadata,
      }))
      diagnostic('education-request', 'completed', response.metadata.source)
    } catch (error) {
      if (controller.signal.aborted || currentRequestId !== requestId.current) return
      updateResponse(conversationId, responseId, (message) => ({
        ...message,
        text: errorText(error, copy),
        status: 'error',
      }))
      setStatusMessage(errorText(error, copy))
      diagnostic(
        'education-request',
        'failed',
        error instanceof AIServiceError ? error.details.code : 'unknown_error',
      )
    } finally {
      if (currentRequestId === requestId.current) {
        abortController.current = null
        setIsRunning(false)
      }
    }
  }

  function startEducationRequest() {
    if (!selectedScenario) {
      setStatusMessage(copy.noPrompt)
      return
    }
    if (cloudMayBeUsed) {
      setPendingConsent(selectedScenario.id)
      return
    }
    void submitEducation(selectedScenario.id, false)
  }

  function cancelRequest() {
    requestId.current += 1
    abortController.current?.abort()
    abortController.current = null
    setIsRunning(false)
    setStatusMessage(copy.canceled)
    if (activeConversation) {
      setConversations((current) => current.map((conversation) =>
        conversation.id === activeConversation.id
          ? {
              ...conversation,
              messages: conversation.messages.filter((message) => message.status !== 'pending'),
            }
          : conversation,
      ))
    }
    diagnostic('request', 'cancelled')
  }

  function startNewConversation() {
    if (isRunning) return
    requestId.current += 1
    abortController.current?.abort()
    setStatusMessage('')
    setPendingConsent(null)
    setActiveConversationId(null)
    lastAction.current = null
    setPrivateQuestion('')
  }

  function clearConversations() {
    if (isRunning) cancelRequest()
    setConversations([])
    setActiveConversationId(null)
    setClearDialogOpen(false)
    lastAction.current = null
    setStatusMessage('')
  }

  async function copyResponse(message: CoachMessage) {
    try {
      await navigator.clipboard.writeText(message.text)
      setCopiedMessageId(message.id)
      window.setTimeout(() => setCopiedMessageId(null), 2000)
    } catch {
      setStatusMessage(copy.copyFailed)
    }
  }

  function retryLastAction() {
    const action = lastAction.current
    if (!action) return
    if (action.kind === 'private') {
      void submitPrivate(action.question)
      return
    }
    if (action.requestedMode !== 'only_on_device') {
      setRequestedMode(action.requestedMode)
      setPendingConsent(action.scenarioId)
      return
    }
    void submitEducation(action.scenarioId, false)
  }

  async function prepareModel() {
    setIsPreparing(true)
    setStatusMessage('')
    diagnostic('model-preparation', 'started')
    try {
      await prepareOnDeviceModel(language, undefined, 'text')
      const result = await getDeviceModelAvailability(language, 'text')
      setDeviceStatus(result.status)
      if (result.status !== 'available') setStatusMessage(copy.modelUnknown)
      diagnostic('model-preparation', result.status)
    } catch (error) {
      setStatusMessage(errorText(error, copy))
      diagnostic(
        'model-preparation',
        'failed',
        error instanceof AIServiceError ? error.details.code : 'unknown_error',
      )
    } finally {
      setIsPreparing(false)
    }
  }

  const scenarioForConsent = pendingConsent
    ? getPlaygroundScenario(pendingConsent)
    : undefined
  const canSendPrivate = mode === 'private' && privateQuestion.trim().length > 0 && !isRunning

  return (
    <>
      <PageMeta
        description={copy.description}
        title={copy.title}
      />
      <PageHeader
        description={copy.description}
        eyebrow={language === 'fr' ? 'Assistant hybride · confidentialité d’abord' : 'Hybrid assistant · privacy first'}
        title={copy.title}
      >
        <Badge tone={mode === 'private' ? 'primary' : 'warning'}>
          {mode === 'private'
            ? <><LockKeyhole aria-hidden="true" size={14} /> {copy.localOnly}</>
            : <><ShieldCheck aria-hidden="true" size={14} /> {copy.chooseQuestion}</>}
        </Badge>
      </PageHeader>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,0.34fr)]">
        <section className="min-w-0 space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={copy.title}>
              <ModeButton
                active={mode === 'private'}
                description={copy.privateDescription}
                icon={<LockKeyhole aria-hidden="true" size={17} />}
                label={copy.privateMode}
                onClick={() => switchMode('private')}
              />
              <ModeButton
                active={mode === 'education'}
                description={copy.educationDescription}
                icon={<Bot aria-hidden="true" size={17} />}
                label={copy.educationMode}
                onClick={() => switchMode('education')}
              />
            </div>
            {demo && (
              <p className="mt-4 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
                {copy.fictional}
              </p>
            )}
          </Card>

          {mode === 'private' ? (
            <Card className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <LockKeyhole aria-hidden="true" size={18} />
                </span>
                <div>
                  <h2 className="font-display text-base font-extrabold text-foreground">{copy.privateMode}</h2>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{copy.privateDescription}</p>
                  {demo && <p className="mt-2 text-xs font-semibold text-warning">{copy.fictional}</p>}
                </div>
              </div>
              <label className="mt-4 block text-sm font-bold text-foreground" htmlFor="private-coach-question">
                {copy.question}
              </label>
              <textarea
                className="mt-2 min-h-24 w-full resize-y rounded-xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                disabled={isRunning}
                id="private-coach-question"
                maxLength={1600}
                onChange={(event) => setPrivateQuestion(event.target.value)}
                placeholder={copy.questionPlaceholder}
                value={privateQuestion}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
                  <LockKeyhole aria-hidden="true" size={14} />
                  {copy.localOnly}
                </p>
                <div className="flex gap-2">
                  {isRunning && <Button onClick={cancelRequest} size="sm" variant="outline"><X aria-hidden="true" size={15} />{copy.cancelRequest}</Button>}
                  <Button disabled={!canSendPrivate} onClick={() => void submitPrivate(privateQuestion)}>
                    <ArrowUpRight aria-hidden="true" size={16} />
                    {copy.ask}
                  </Button>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5">
              <h2 className="font-display text-base font-extrabold text-foreground">{copy.chooseQuestion}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{copy.educationDescription}</p>
              <div className="mt-4 grid gap-2">
                {scenarios.map((scenario) => {
                  const selected = scenario.id === selectedScenario?.id
                  return (
                    <button
                      aria-pressed={selected}
                      className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${selected ? 'border-primary/40 bg-primary/5' : 'border-border bg-surface hover:bg-muted/40'}`}
                      key={scenario.id}
                      onClick={() => {
                        setSelectedScenarioId(scenario.id)
                        setStatusMessage('')
                      }}
                      type="button"
                    >
                      <span className="block text-sm font-bold text-foreground">{scenario.title}</span>
                      <span className="mt-1 block text-xs leading-5 text-muted-foreground">{scenario.description}</span>
                      <span className="mt-2 block text-sm leading-6 text-foreground">{scenario.prompt}</span>
                    </button>
                  )
                })}
              </div>
              <label className="mt-4 block text-xs font-bold text-foreground" htmlFor="coach-inference-mode">
                {copy.mode}
              </label>
              <select
                className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                id="coach-inference-mode"
                onChange={(event) => setRequestedMode(event.target.value as InferenceMode)}
                value={requestedMode}
              >
                {inferenceModes.map((item) => (
                  <option key={item.value} value={item.value}>{copy[item.label]}</option>
                ))}
              </select>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
                  <LockKeyhole aria-hidden="true" size={14} />
                  {copy.inMemory}
                </p>
                <div className="flex gap-2">
                  {isRunning && <Button onClick={cancelRequest} size="sm" variant="outline"><X aria-hidden="true" size={15} />{copy.cancelRequest}</Button>}
                  <Button disabled={isRunning || !selectedScenario} onClick={startEducationRequest}>
                    <ArrowUpRight aria-hidden="true" size={16} />
                    {copy.chooseQuestion}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <Card className="min-h-72 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-foreground">{copy.response}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{copy.inMemory}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button onClick={startNewConversation} size="sm" variant="outline">
                  <Plus aria-hidden="true" size={15} />{copy.newConversation}
                </Button>
                {activeConversation && (
                  <Button
                    disabled={isRunning}
                    onClick={() => setActiveConversationId(null)}
                    size="sm"
                    variant="ghost"
                  >
                    {language === 'fr' ? 'Fermer' : 'Close'}
                  </Button>
                )}
              </div>
            </div>
            {!activeConversation?.messages.length && !isRunning && (
              <div className="grid min-h-52 place-items-center px-4 text-center">
                <p className="max-w-sm text-sm leading-6 text-muted-foreground">{copy.noMessages}</p>
              </div>
            )}
            <div aria-live="polite" className="mt-4 space-y-4">
              {activeConversation?.messages.map((message) => (
                <article
                  className={`rounded-xl border p-3 ${message.role === 'user' ? 'border-primary/20 bg-primary/5' : 'border-border bg-background'}`}
                  key={message.id}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">
                      {message.role === 'user'
                        ? (language === 'fr' ? 'Vous' : 'You')
                        : copy.title}
                    </span>
                    {message.status === 'pending' && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <LoaderCircle aria-hidden="true" className="animate-spin" size={13} />
                        {copy.loading}
                      </span>
                    )}
                    {message.status === 'complete' && message.role === 'assistant' && (
                      <Button
                        aria-label={copiedMessageId === message.id ? copy.copied : copy.copy}
                        onClick={() => void copyResponse(message)}
                        size="sm"
                        variant="ghost"
                      >
                        {copiedMessageId === message.id
                          ? <Check aria-hidden="true" size={15} />
                          : <Clipboard aria-hidden="true" size={15} />}
                        {copiedMessageId === message.id ? copy.copied : copy.copy}
                      </Button>
                    )}
                  </div>
                  {message.text && (
                    <div className="prose prose-sm mt-2 max-w-none break-words text-foreground dark:prose-invert prose-headings:font-display prose-a:text-primary prose-li:marker:text-secondary">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.text}</ReactMarkdown>
                    </div>
                  )}
                  {message.status === 'complete' && message.metadata && (
                    <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
                      {copy.source}: {message.metadata.source} · {copy.modeLabel}: {message.metadata.requestedMode} · {copy.duration}: {message.metadata.durationMs} {copy.ms}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </Card>
          <p className="text-xs leading-5 text-muted-foreground">
            {copy.aiDisclaimer}{' '}
            <Link className="font-semibold text-primary hover:underline" to="/privacy">
              {language === 'fr' ? 'Centre de confidentialité' : 'Privacy Center'}
            </Link>
          </p>
        </section>

        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-bold text-foreground">
              {language === 'fr' ? 'État vérifiable' : 'Observable status'}
            </h2>
            <div className="mt-3 space-y-3 text-xs leading-5 text-muted-foreground">
              <p className="flex items-start gap-2">
                {online
                  ? <Wifi aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={15} />
                  : <WifiOff aria-hidden="true" className="mt-0.5 shrink-0 text-warning" size={15} />}
                {online ? copy.networkOnline : copy.networkOffline}
              </p>
              <p className="flex items-start gap-2">
                <Cpu aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={15} />
                {deviceStatus === 'available' ? copy.modelReady
                  : deviceStatus === 'downloadable' || deviceStatus === 'downloading' ? copy.modelDownloadable
                    : deviceStatus === 'unsupported' || deviceStatus === 'unavailable' ? copy.modelUnavailable
                      : copy.modelUnknown}
              </p>
              <p className="flex items-start gap-2">
                <MessageSquareText aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={15} />
                {copy.cloudUnknown}
              </p>
              {mode === 'private' && (
                <p className="flex items-start gap-2">
                  <LockKeyhole aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={15} />
                  {copy.localOnly}
                </p>
              )}
            </div>
            <Button
              className="mt-4 w-full"
              disabled={isPreparing || deviceStatus === 'available'}
              onClick={() => void prepareModel()}
              variant="outline"
            >
              {isPreparing
                ? <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
                : <Cpu aria-hidden="true" size={15} />}
              {isPreparing ? copy.preparingNow : copy.preparing}
            </Button>
          </Card>

          {mode === 'private' && (
            <Card className="p-4">
              <h2 className="text-sm font-bold text-foreground">{copy.contextTitle}</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{copy.contextDescription}</p>
              {contextPreview ? (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 font-sans text-xs leading-5 text-foreground">
                  {contextPreview}
                </pre>
              ) : (
                <p className="mt-3 text-xs text-warning">{copy.error}</p>
              )}
            </Card>
          )}

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">{copy.history}</h2>
              <Button
                disabled={!conversations.length || isRunning}
                onClick={() => setClearDialogOpen(true)}
                size="sm"
                variant="ghost"
              >
                <Trash2 aria-hidden="true" size={14} />
              </Button>
            </div>
            {conversations.length ? (
              <div className="mt-3 space-y-2">
                {conversations.map((conversation) => (
                  <button
                    aria-current={conversation.id === activeConversationId ? 'page' : undefined}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${conversation.id === activeConversationId ? 'border-primary/40 bg-primary/5' : 'border-border hover:bg-muted/40'}`}
                    key={conversation.id}
                    onClick={() => {
                      if (isRunning) return
                      setActiveConversationId(conversation.id)
                      setMode(conversation.mode)
                      setStatusMessage('')
                    }}
                    type="button"
                  >
                    <span className="block truncate font-bold text-foreground">{conversation.title}</span>
                    <span className="mt-1 block text-muted-foreground">
                      {conversation.mode === 'private' ? copy.privateMode : copy.educationMode}
                      {' · '}{conversation.messages.length}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs leading-5 text-muted-foreground">{copy.noHistory}</p>
            )}
          </Card>
        </aside>
      </div>

      {statusMessage && (
        <p aria-live="polite" className="mt-4 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-foreground" role="status">
          {statusMessage}
          {lastAction.current && !isRunning && statusMessage !== copy.canceled && (
            <Button className="ml-3" onClick={retryLastAction} size="sm" variant="outline">
              {copy.retry}
            </Button>
          )}
        </p>
      )}

      <Dialog
        description={copy.confirmClear}
        onClose={() => setClearDialogOpen(false)}
        open={clearDialogOpen}
        title={copy.clearHistory}
        alert
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setClearDialogOpen(false)} variant="outline">{copy.cancel}</Button>
          <Button onClick={clearConversations} variant="danger">{copy.confirm}</Button>
        </div>
      </Dialog>

      <Dialog
        description={copy.consentText}
        onClose={() => {
          setPendingConsent(null)
          setStatusMessage(copy.consentCanceled)
        }}
        open={Boolean(pendingConsent)}
        title={copy.consentTitle}
      >
        {scenarioForConsent?.kind === 'education' && (
          <div className="rounded-xl border border-border bg-muted/40 p-4">
            <p className="text-xs font-bold text-muted-foreground">{scenarioForConsent.title}</p>
            <p className="mt-2 text-sm leading-6 text-foreground">{scenarioForConsent.prompt}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              {copy.modeLabel}: {requestedMode}. {copy.inMemory}
            </p>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            onClick={() => {
              setPendingConsent(null)
              setStatusMessage(copy.consentCanceled)
            }}
            variant="outline"
          >
            {copy.cancel}
          </Button>
          <Button
            disabled={!scenarioForConsent || isRunning}
            onClick={() => {
              if (!pendingConsent) return
              void submitEducation(pendingConsent, true)
            }}
          >
            <ArrowUpRight aria-hidden="true" size={15} />
            {copy.sendOnce}
          </Button>
        </div>
      </Dialog>
    </>
  )
}

function ModeButton({
  active,
  description,
  icon,
  label,
  onClick,
}: {
  active: boolean
  description: string
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className={`flex min-h-20 items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${active ? 'border-primary/40 bg-primary/5' : 'border-border bg-surface hover:bg-muted/40'}`}
      onClick={onClick}
      type="button"
    >
      <span className={`mt-0.5 ${active ? 'text-primary' : 'text-muted-foreground'}`}>{icon}</span>
      <span>
        <span className="block text-sm font-bold text-foreground">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-muted-foreground">{description}</span>
      </span>
    </button>
  )
}
