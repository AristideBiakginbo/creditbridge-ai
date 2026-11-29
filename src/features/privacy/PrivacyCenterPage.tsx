import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, Download, LockKeyhole, ShieldCheck, Trash2, Upload, Wifi, WifiOff } from 'lucide-react'
import { useAuth } from '../../app/providers/useAuth'
import { useLanguage } from '../../app/providers/useLanguage'
import { AccountTransactionRepository } from '../../lib/db/transactionRepository'
import { downloadTransactionsCsv } from '../../lib/finance/transactionCsv'
import {
  getAppCheckDiagnostic,
  getAppCheckTokenDiagnostic,
  verifyAppCheckTokenAcquisition,
} from '../../lib/appCheck'
import type { AppCheckDiagnostic, AppCheckTokenDiagnostic } from '../../lib/appCheck'
import { getDeviceModelAvailability, type DeviceModelAvailability } from '../../lib/ai/capabilities'
import { useLocalBusinessData } from '../financial-tools/useLocalBusinessData'
import { PageMeta } from '../../components/common/PageMeta'
import { PageHeader } from '../../components/common/PageHeader'
import { Card } from '../../components/ui/Card'
import { Dialog } from '../../components/common/Dialog'
import { Button } from '../../components/ui/Button'
import {
  createLocalBackup,
  downloadLocalBackup,
  parseLocalBackupText,
  previewLocalBackup,
  restoreLocalBackup,
  type BackupPreview,
  type RestoreResult,
} from '../../lib/backup/localBackup'

export function PrivacyCenterPage() {
  const { uid } = useAuth()
  const { language } = useLanguage()
  const french = language === 'fr'
  const { business, transactions, status: workspaceStatus, error: workspaceError, retry: retryWorkspace } = useLocalBusinessData()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [deleted, setDeleted] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [appCheck] = useState<AppCheckDiagnostic>(getAppCheckDiagnostic)
  const [appCheckToken, setAppCheckToken] = useState<AppCheckTokenDiagnostic>(getAppCheckTokenDiagnostic)
  const [device, setDevice] = useState<DeviceModelAvailability['status']>('unknown')
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null)
  const [backupError, setBackupError] = useState('')
  const [backupSuccess, setBackupSuccess] = useState<RestoreResult | null>(null)
  const [restoreConfirm, setRestoreConfirm] = useState(false)
  const [backupScope, setBackupScope] = useState('')

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    let active = true
    void verifyAppCheckTokenAcquisition().then((diagnostic) => {
      if (active) setAppCheckToken(diagnostic)
    })
    void getDeviceModelAvailability(language, 'text').then((result) => {
      if (active) setDevice(result.status)
    })
    return () => {
      active = false
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [language])

  async function removeLocalData() {
    if (!uid || !business) return
    setError('')
    try {
      await new AccountTransactionRepository(uid, business.id).clearLocalData()
      setDeleted(true)
      setConfirm(false)
    } catch (caught) {
      setError(caught instanceof Error
        ? caught.message
        : (french ? 'Suppression impossible.' : 'Could not delete local data.'))
      setConfirm(false)
    }
  }

  async function exportBackup() {
    if (!uid || !business) return
    setBackupError('')
    setBackupSuccess(null)
    try {
      const backup = await createLocalBackup(
        uid,
        business,
        [],
      )
      downloadLocalBackup(backup)
    } catch (caught) {
      setBackupError(caught instanceof Error
        ? caught.message
        : (french ? 'La sauvegarde n’a pas pu être créée.' : 'The backup could not be created.'))
    }
  }

  async function selectBackupFile(file: File | null) {
    setBackupPreview(null)
    setBackupSuccess(null)
    setBackupError('')
    if (!file) return
    if (file.size > 25 * 1024 * 1024) {
      setBackupError(french
        ? 'Ce fichier dépasse la taille maximale autorisée.'
        : 'This file exceeds the maximum allowed size.')
      return
    }
    try {
      const text = await file.text()
      const backup = parseLocalBackupText(text)
      setBackupPreview(previewLocalBackup(backup))
      setBackupScope(uid && business ? JSON.stringify([uid, business.id]) : '')
    } catch (caught) {
      setBackupError(caught instanceof Error
        ? caught.message
        : (french ? 'Ce fichier de sauvegarde est invalide.' : 'This backup file is invalid.'))
    }
  }

  async function confirmRestore() {
    if (!uid || !business || !backupPreview) return
    if (backupScope !== JSON.stringify([uid, business.id])) {
      setBackupError(french
        ? 'Le compte ou l’entreprise a changé. Sélectionnez à nouveau la sauvegarde.'
        : 'The account or business changed. Select the backup again.')
      setRestoreConfirm(false)
      setBackupPreview(null)
      return
    }
    setBackupError('')
    setBackupSuccess(null)
    try {
      const result = await restoreLocalBackup(uid, business, backupPreview.backup)
      setBackupSuccess(result)
      setRestoreConfirm(false)
      setBackupPreview(null)
    } catch (caught) {
      setRestoreConfirm(false)
      setBackupError(caught instanceof Error
        ? caught.message
        : (french ? 'La restauration a échoué.' : 'Restoration failed.'))
    }
  }

  const copy = {
    title: french ? 'Centre de confidentialité' : 'Privacy Center',
    description: french ? 'Comprenez le stockage, l’inférence et les contrôles réellement utilisés.' : 'Understand the storage, inference, and controls actually in use.',
    localTitle: french ? 'Données financières locales' : 'Local financial data',
    localBody: french
      ? 'Les transactions sont conservées dans IndexedDB sur cet appareil. Le stockage du navigateur n’est pas chiffré par défaut. Les données de démonstration sont isolées et synthétiques.'
      : 'Transactions are stored in IndexedDB on this device. Browser storage is not encrypted by default. Demonstration data is separate and synthetic.',
    profileTitle: french ? 'Profil cloud' : 'Cloud profile',
    profileBody: french
      ? 'Le profil et les métadonnées professionnelles sont enregistrés dans Firestore. Aucune transaction ni reçu financier n’y est synchronisé.'
      : 'The account profile and business metadata are stored in Firestore. Financial transactions and receipts are not synchronized there.',
    syncTitle: french ? 'Synchronisation financière' : 'Financial synchronization',
    syncBody: french
      ? 'La synchronisation cloud des transactions est désactivée et n’est pas implémentée.'
      : 'Cloud synchronization of transactions is disabled and is not implemented.',
    aiTitle: french ? 'Assistant IA et consentement' : 'AI assistant and consent',
    aiBody: french
      ? 'Les questions financières privées sont limitées au mode ONLY_ON_DEVICE et ne sont pas conservées après la session de la page. Les questions éducatives cloud sont prédéfinies et nécessitent un consentement distinct à chaque requête. Aucun historique privé n’est envoyé au cloud.'
      : 'Private financial questions are restricted to ONLY_ON_DEVICE and are not retained after the page session. Cloud-capable education uses predefined prompts and requires separate consent for every request. Private conversation history is never sent to the cloud.',
    model: french ? 'Disponibilité du modèle navigateur' : 'Browser model availability',
    appCheck: french ? 'État App Check' : 'App Check status',
    appCheckNote: french
      ? 'L’initialisation du SDK et l’acquisition d’un jeton ne prouvent pas l’application des contrôles côté projet.'
      : 'SDK initialization and token acquisition do not prove project-side enforcement.',
    online: french ? 'En ligne selon le navigateur' : 'Browser reports online',
    offline: french ? 'Hors ligne selon le navigateur' : 'Browser reports offline',
    exportTitle: french ? 'Exporter les transactions locales' : 'Export local transactions',
    exportBody: french
      ? 'Télécharge un CSV des transactions de l’entreprise active. Les données ne sont pas envoyées au serveur.'
      : 'Downloads a CSV of the active business transactions. The data is not uploaded to a server.',
    export: french ? 'Télécharger le CSV local' : 'Download local CSV',
    noBusiness: french ? 'Aucune entreprise active à exporter.' : 'No active business to export.',
    deleteTitle: french ? 'Supprimer les données locales du compte' : 'Delete local account data',
    deleteBody: french
      ? 'Supprime les transactions, lots, préférences, profils et entreprises locaux associés à ce compte sur cet appareil. Ne modifie pas Firestore ni les autres comptes.'
      : 'Removes local transactions, batches, preferences, profiles, and businesses associated with this account on this device. It does not change Firestore or other accounts.',
    delete: french ? 'Supprimer les données locales' : 'Delete local data',
    confirm: french ? 'Confirmer la suppression locale ?' : 'Confirm local deletion?',
    confirmBody: french
      ? 'Cette suppression est limitée au stockage IndexedDB local de ce compte. Elle ne peut pas être annulée.'
      : 'This deletion is limited to this account’s local IndexedDB data. It cannot be undone.',
    deleteNow: french ? 'Supprimer définitivement' : 'Delete permanently',
    cancel: french ? 'Annuler' : 'Cancel',
    deleted: french ? 'Données locales du compte supprimées.' : 'Local account data deleted.',
    noModel: french ? 'Non disponible ou non pris en charge' : 'Unavailable or unsupported',
    modelAvailable: french ? 'Disponible selon le navigateur' : 'Available according to browser',
    modelDownload: french ? 'Téléchargement requis selon le navigateur' : 'Download required according to browser',
    modelUnknown: french ? 'Inconnu ou non vérifié' : 'Unknown or not checked',
    checkInitialized: french ? 'SDK initialisé' : 'SDK initialized',
    checkFailed: french ? 'Échec d’initialisation' : 'Initialization failed',
    checkMissing: french ? 'Configuration manquante' : 'Configuration missing',
    tokenUntested: french ? 'Jeton non testé' : 'Token not tested',
    workspaceUnavailableTitle: french ? 'Espace professionnel indisponible' : 'Business workspace unavailable',
    workspaceUnavailableBody: french
      ? 'Les données financières locales ne peuvent être exportées ou restaurées tant que le compte actif et son entreprise n’ont pas été vérifiés.'
      : 'Local financial data cannot be exported or restored until the active account and business have been verified.',
    workspaceLoading: french ? 'Chargement des métadonnées professionnelles…' : 'Loading business metadata…',
    profileUnavailable: french ? 'Le profil du compte n’a pas pu être chargé. Vérifiez la connexion et réessayez.' : 'The account profile could not be loaded. Check your connection and retry.',
    businessNotFound: french ? 'La société active est introuvable dans le compte connecté.' : 'The active business was not found in the signed-in account.',
    ownershipMismatch: french ? 'La société active n’appartient pas à ce compte.' : 'The active business is not owned by this account.',
    offlineCached: french ? 'Espace ouvert avec les métadonnées mises en cache hors ligne.' : 'Workspace opened with cached metadata while offline.',
    offlineNoCache: french ? 'Vous êtes hors ligne et aucune métadonnée professionnelle n’est disponible sur cet appareil.' : 'You are offline and no business metadata is cached on this device.',
    recoverableError: french ? 'Les métadonnées professionnelles n’ont pas pu être mises à jour. Réessayez.' : 'Business metadata could not be refreshed. Retry.',
    retryWorkspace: french ? 'Réinitialiser les métadonnées professionnelles' : 'Retry workspace initialization',
    backupTitle: french ? 'Sauvegarde locale et restauration' : 'Local backup and restore',
    backupBody: french
      ? 'Créez un fichier JSON versionné contenant les registres financiers de l’entreprise active. La restauration est locale, atomique, sans écrasement et sans envoi cloud.'
      : 'Create a versioned JSON file containing the active business financial records. Restoration is local, atomic, non-overwriting, and never sent to the cloud.',
    backupWarning: french
      ? 'Avertissement : le JSON n’est pas chiffré et contient des informations financières sensibles. Conservez-le dans un lieu sécurisé.'
      : 'Warning: JSON is not encrypted and contains sensitive financial information. Store it securely.',
    originWarning: french
      ? 'IndexedDB est isolé par origine, appareil et profil navigateur. Le stockage sur localhost:5173 n’est pas partagé avec localhost:4173 ou un autre domaine.'
      : 'IndexedDB is isolated by origin, device, and browser profile. Records on localhost:5173 are not shared with localhost:4173 or another origin.',
    exportBackup: french ? 'Télécharger la sauvegarde JSON' : 'Download JSON backup',
    includeConversations: french ? 'Prévoir l’historique conversationnel, si fourni par le module IA' : 'Allow conversation history, if supplied by the AI module',
    conversationNote: french
      ? 'La conversation du Coach reste une session en mémoire et n’est pas actuellement conservée pour l’ajouter automatiquement à une sauvegarde.'
      : 'Coach conversations remain session-only and are not currently retained to include automatically in a backup.',
    importBackup: french ? 'Choisir un fichier de sauvegarde' : 'Choose backup file',
    previewTitle: french ? 'Aperçu avant restauration' : 'Preview before restore',
    previewBusiness: french ? 'Entreprise du fichier' : 'File business',
    previewGenerated: french ? 'Générée le' : 'Generated',
    previewSchema: french ? 'Version du format' : 'Format version',
    previewTransactions: french ? 'Transactions' : 'Transactions',
    previewBudgets: french ? 'Budgets' : 'Budgets',
    previewGoals: french ? 'Objectifs' : 'Goals',
    previewContributions: french ? 'Contributions' : 'Contributions',
    previewObligations: french ? 'Créances/dettes' : 'Receivables/debts',
    previewSettlements: french ? 'Règlements' : 'Settlements',
    previewConversations: french ? 'Messages conversationnels' : 'Conversation messages',
    restore: french ? 'Vérifier et restaurer' : 'Review and restore',
    restoreConfirm: french ? 'Confirmer la restauration locale ?' : 'Confirm local restoration?',
    restoreDescription: french
      ? 'Les identifiants du fichier seront ignorés pour la propriété : seuls le compte actif et son entreprise active recevront les données. Les doublons existants seront conservés sans écrasement. La transaction IndexedDB sera annulée en cas d’erreur.'
      : 'Ownership identifiers in the file will be ignored: only the active account and business will receive data. Existing duplicates will be retained without overwrite. An IndexedDB transaction will roll back on error.',
    restoreNow: french ? 'Restaurer les données nouvelles' : 'Restore new records',
    restoreSuccess: french ? 'Restauration terminée' : 'Restoration complete',
    restoreImported: french ? 'enregistrements ajoutés' : 'records added',
    restoreSkipped: french ? 'doublons conservés' : 'duplicates preserved',
  }

  const modelStatus = device === 'available' ? copy.modelAvailable
    : device === 'downloadable' || device === 'downloading' ? copy.modelDownload
      : device === 'unsupported' || device === 'unavailable' ? copy.noModel
        : copy.modelUnknown
  const appCheckStatus = !appCheck ? copy.modelUnknown
    : appCheck.sdk === 'initialized' ? copy.checkInitialized
      : appCheck.sdk === 'failed' ? copy.checkFailed
        : copy.checkMissing
  const appCheckTokenStatus =
    appCheckToken.status === 'acquired'
      ? (french ? 'Jeton acquis' : 'Token acquired')
      : appCheckToken.status === 'failed'
        ? (french ? 'Acquisition du jeton échouée' : 'Token acquisition failed')
        : copy.tokenUntested
  const workspaceCanOperate =
    Boolean(business)
    && (workspaceStatus === 'workspace-ready' || workspaceStatus === 'offline-cached')

  return (
    <>
      <PageMeta description={copy.description} title={copy.title} />
      <PageHeader
        description={copy.description}
        eyebrow={french ? 'Protection' : 'Privacy'}
        title={copy.title}
      />
      <div className="grid max-w-4xl gap-4">
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <LockKeyhole aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={18} />
            <div>
              <h2 className="font-bold text-foreground">{copy.localTitle}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.localBody}</p>
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.workspaceUnavailableTitle}</h2>
          {workspaceStatus === 'workspace-ready' ? (
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {french ? 'Le compte et l’entreprise active sont vérifiés.' : 'The account and active business are verified.'}
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {workspaceStatus === 'auth-loading' || workspaceStatus === 'profile-loading' || workspaceStatus === 'business-loading'
                  ? copy.workspaceLoading
                  : workspaceStatus === 'profile-unavailable'
                    ? copy.profileUnavailable
                    : workspaceStatus === 'business-not-found'
                      ? copy.businessNotFound
                      : workspaceStatus === 'ownership-mismatch'
                        ? copy.ownershipMismatch
                        : workspaceStatus === 'offline-cached'
                          ? copy.offlineCached
                          : workspaceStatus === 'offline-no-cache'
                            ? copy.offlineNoCache
                            : copy.recoverableError}
              </p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{copy.workspaceUnavailableBody}</p>
              {workspaceStatus !== 'auth-loading' && workspaceStatus !== 'profile-loading' && (
                <Button className="mt-4" onClick={retryWorkspace} variant="outline">
                  {copy.retryWorkspace}
                </Button>
              )}
            </>
          )}
          {workspaceError && workspaceStatus !== 'workspace-ready' && (
            <p className="mt-3 text-xs text-muted-foreground" role="status">
              {french ? 'Code diagnostique : ' : 'Diagnostic code: '}{workspaceError}
            </p>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.profileTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.profileBody}</p>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.syncTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.syncBody}</p>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.aiTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.aiBody}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <StatusRow icon={online ? <Wifi aria-hidden="true" size={15} /> : <WifiOff aria-hidden="true" size={15} />} label={online ? copy.online : copy.offline} />
            <StatusRow icon={<ShieldCheck aria-hidden="true" size={15} />} label={`${copy.model}: ${modelStatus}`} />
            <StatusRow icon={<ShieldCheck aria-hidden="true" size={15} />} label={`${copy.appCheck}: ${appCheckStatus} · ${appCheckTokenStatus}`} />
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">{copy.appCheckNote}</p>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.exportTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.exportBody}</p>
          <Button
            className="mt-4"
            disabled={!workspaceCanOperate}
            onClick={() => downloadTransactionsCsv(transactions, language)}
            variant="outline"
          >
            <Download aria-hidden="true" size={16} />{copy.export}
          </Button>
          {!business && <p className="mt-2 text-xs text-muted-foreground">{copy.noBusiness}</p>}
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.backupTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.backupBody}</p>
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs leading-5 text-foreground">
            <AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0 text-warning" size={16} />
            {copy.backupWarning}
          </p>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">{copy.originWarning}</p>
          <p className="mt-4 rounded-lg border border-border p-3 text-xs leading-5 text-muted-foreground">
            {copy.conversationNote}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={!workspaceCanOperate} onClick={() => void exportBackup()} variant="outline">
              <Download aria-hidden="true" size={16} />{copy.exportBackup}
            </Button>
            <label
              className="grid min-w-0 flex-1 basis-64 gap-1.5 text-xs font-semibold text-foreground"
              htmlFor="creditbridge-backup-file"
            >
              {copy.importBackup}
              <input
                accept=".json,application/json"
                aria-describedby="creditbridge-backup-file-help"
                className="block min-h-11 w-full cursor-pointer rounded-lg border border-border bg-background text-sm text-foreground file:mr-3 file:min-h-11 file:border-0 file:bg-primary file:px-4 file:text-sm file:font-bold file:text-primary-foreground"
                disabled={!workspaceCanOperate}
                id="creditbridge-backup-file"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  void selectBackupFile(file)
                  event.target.value = ''
                }}
                type="file"
              />
              <span className="sr-only" id="creditbridge-backup-file-help">
                {copy.backupWarning}
              </span>
            </label>
          </div>
          {backupPreview && (
            <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
              <h3 className="text-sm font-bold text-foreground">{copy.previewTitle}</h3>
              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <PreviewRow label={copy.previewBusiness} value={backupPreview.backup.business.name} />
                <PreviewRow label={copy.previewGenerated} value={backupPreview.backup.generatedAt} />
                <PreviewRow label={copy.previewSchema} value={String(backupPreview.backup.schemaVersion)} />
                <PreviewRow label={copy.previewTransactions} value={String(backupPreview.counts.transactions)} />
                <PreviewRow label={copy.previewBudgets} value={String(backupPreview.counts.budgets)} />
                <PreviewRow label={copy.previewGoals} value={String(backupPreview.counts.savingsGoals)} />
                <PreviewRow label={copy.previewContributions} value={String(backupPreview.counts.contributions)} />
                <PreviewRow label={copy.previewObligations} value={String(backupPreview.counts.obligations)} />
                <PreviewRow label={copy.previewSettlements} value={String(backupPreview.counts.settlements)} />
                <PreviewRow label={copy.previewConversations} value={String(backupPreview.counts.conversationMessages)} />
              </dl>
              <Button className="mt-4" disabled={!workspaceCanOperate} onClick={() => setRestoreConfirm(true)} variant="primary">
                <Upload aria-hidden="true" size={15} />{copy.restore}
              </Button>
            </div>
          )}
          {backupError && <p className="mt-3 text-xs text-destructive" role="alert">{backupError}</p>}
          {backupSuccess && (
            <p className="mt-3 text-xs text-success" role="status">
              {copy.restoreSuccess}: {backupSuccess.imported} {copy.restoreImported}; {backupSuccess.skippedDuplicates} {copy.restoreSkipped}.
            </p>
          )}
        </Card>
        <Card className="border-destructive/25 p-5">
          <div className="flex items-start gap-3">
            <Trash2 aria-hidden="true" className="mt-0.5 shrink-0 text-destructive" size={18} />
            <div>
              <h2 className="font-bold text-foreground">{copy.deleteTitle}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.deleteBody}</p>
              <Button className="mt-4" disabled={!workspaceCanOperate} onClick={() => setConfirm(true)} variant="outline">{copy.delete}</Button>
              {error && <p className="mt-3 text-xs text-destructive" role="alert">{error}</p>}
              {deleted && <p className="mt-3 text-xs text-success" role="status">{copy.deleted}</p>}
            </div>
          </div>
        </Card>
      </div>
      <Dialog
        description={copy.confirmBody}
        open={confirm}
        title={copy.confirm}
        onClose={() => setConfirm(false)}
        alert
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)} variant="outline">{copy.cancel}</Button>
          <Button onClick={() => void removeLocalData()} variant="danger">{copy.deleteNow}</Button>
        </div>
      </Dialog>
      <Dialog
        description={copy.restoreDescription}
        open={restoreConfirm}
        title={copy.restoreConfirm}
        onClose={() => setRestoreConfirm(false)}
        alert
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setRestoreConfirm(false)} variant="outline">{copy.cancel}</Button>
          <Button disabled={!workspaceCanOperate} onClick={() => void confirmRestore()} variant="primary">{copy.restoreNow}</Button>
        </div>
      </Dialog>
    </>
  )
}

function StatusRow({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <span className="text-primary">{icon}</span>{label}
    </p>
  )
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 rounded-lg bg-background px-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="max-w-[60%] truncate text-right font-semibold text-foreground">{value}</dd>
    </div>
  )
}
