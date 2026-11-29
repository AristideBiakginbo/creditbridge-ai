import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Download, LockKeyhole, ShieldCheck, Trash2, Wifi, WifiOff } from 'lucide-react'
import { useAuth } from '../../app/providers/useAuth'
import { useLanguage } from '../../app/providers/useLanguage'
import { AccountTransactionRepository } from '../../lib/db/transactionRepository'
import { downloadTransactionsCsv } from '../../lib/finance/transactionCsv'
import { getAppCheckDiagnostic } from '../../lib/appCheck'
import type { AppCheckDiagnostic } from '../../lib/appCheck'
import { getDeviceModelAvailability, type DeviceModelAvailability } from '../../lib/ai/capabilities'
import { useLocalBusinessData } from '../financial-tools/useLocalBusinessData'
import { PageMeta } from '../../components/common/PageMeta'
import { PageHeader } from '../../components/common/PageHeader'
import { Card } from '../../components/ui/Card'
import { Dialog } from '../../components/common/Dialog'
import { Button } from '../../components/ui/Button'

export function PrivacyCenterPage() {
  const { uid } = useAuth()
  const { language } = useLanguage()
  const french = language === 'fr'
  const { business, transactions } = useLocalBusinessData()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [deleted, setDeleted] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [appCheck] = useState<AppCheckDiagnostic>(getAppCheckDiagnostic)
  const [device, setDevice] = useState<DeviceModelAvailability['status']>('unknown')

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    let active = true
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
  }

  const modelStatus = device === 'available' ? copy.modelAvailable
    : device === 'downloadable' || device === 'downloading' ? copy.modelDownload
      : device === 'unsupported' || device === 'unavailable' ? copy.noModel
        : copy.modelUnknown
  const appCheckStatus = !appCheck ? copy.modelUnknown
    : appCheck.sdk === 'initialized' ? copy.checkInitialized
      : appCheck.sdk === 'failed' ? copy.checkFailed
        : copy.checkMissing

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
            <StatusRow icon={<ShieldCheck aria-hidden="true" size={15} />} label={`${copy.appCheck}: ${appCheckStatus} · ${appCheck?.token === 'acquired' ? 'token acquired' : copy.tokenUntested}`} />
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">{copy.appCheckNote}</p>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-foreground">{copy.exportTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.exportBody}</p>
          <Button
            className="mt-4"
            disabled={!business}
            onClick={() => downloadTransactionsCsv(transactions, language)}
            variant="outline"
          >
            <Download aria-hidden="true" size={16} />{copy.export}
          </Button>
          {!business && <p className="mt-2 text-xs text-muted-foreground">{copy.noBusiness}</p>}
        </Card>
        <Card className="border-destructive/25 p-5">
          <div className="flex items-start gap-3">
            <Trash2 aria-hidden="true" className="mt-0.5 shrink-0 text-destructive" size={18} />
            <div>
              <h2 className="font-bold text-foreground">{copy.deleteTitle}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.deleteBody}</p>
              <Button className="mt-4" onClick={() => setConfirm(true)} variant="outline">{copy.delete}</Button>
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
