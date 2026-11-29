import { useEffect, useRef, useState } from 'react'
import { Download, RefreshCw, WifiOff, X } from 'lucide-react'
import { useLanguage } from '../../app/providers/useLanguage'
import { Button } from '../ui/Button'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function PwaControls() {
  const { language } = useLanguage()
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [updateReady, setUpdateReady] = useState(false)
  const [offline, setOffline] = useState(() => !navigator.onLine)
  const [dismissed, setDismissed] = useState(false)
  const reloadAfterUpdate = useRef(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    let active = true
    let registration: ServiceWorkerRegistration | undefined
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
      setDismissed(false)
    }
    const handleOnline = () => setOffline(false)
    const handleOffline = () => {
      setOffline(true)
      setDismissed(false)
    }
    const handleControllerChange = () => {
      if (reloadAfterUpdate.current) window.location.reload()
    }
    const handleUpdateFound = () => {
      const installing = registration?.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (active && installing.state === 'installed' && navigator.serviceWorker.controller) {
          setUpdateReady(true)
          setDismissed(false)
        }
      })
    }

    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)
    void navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    }).then((result) => {
      if (!active) return
      registration = result
      if (result.waiting && navigator.serviceWorker.controller) setUpdateReady(true)
      result.addEventListener('updatefound', handleUpdateFound)
      void result.update()
    }).catch(() => {
      if (import.meta.env.DEV) console.info('[PWA] Service worker registration unavailable.')
    })

    return () => {
      active = false
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
      registration?.removeEventListener('updatefound', handleUpdateFound)
    }
  }, [])

  if ((!offline && !installPrompt && !updateReady) || dismissed) return null

  const copy = language === 'fr'
    ? {
        offline: 'Mode hors ligne : seules les pages et ressources déjà chargées sont disponibles. Les contrôles d’accès restent actifs.',
        install: 'Installer l’application',
        update: 'Une mise à jour est prête.',
        reload: 'Recharger pour mettre à jour',
        dismiss: 'Fermer le message',
      }
    : {
        offline: 'Offline: only previously loaded pages and assets are available. Access controls remain active.',
        install: 'Install app',
        update: 'An update is ready.',
        reload: 'Reload to update',
        dismiss: 'Dismiss message',
      }

  async function install() {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  function applyUpdate() {
    navigator.serviceWorker.controller?.postMessage({ type: 'SKIP_WAITING' })
    reloadAfterUpdate.current = true
    setUpdateReady(false)
  }

  return (
    <aside
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 shadow-xl sm:inset-x-auto sm:right-5 sm:bottom-5"
      role="status"
    >
      <div className="flex min-w-0 items-start gap-2 text-xs leading-5 text-foreground">
        {offline ? <WifiOff aria-hidden="true" className="mt-0.5 shrink-0 text-warning" size={16} /> : <Download aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={16} />}
        <span>{offline ? copy.offline : updateReady ? copy.update : copy.install}</span>
      </div>
      <div className="flex items-center gap-2">
        {updateReady && (
          <Button onClick={applyUpdate} size="sm">
            <RefreshCw aria-hidden="true" size={14} />{copy.reload}
          </Button>
        )}
        {installPrompt && (
          <Button onClick={() => void install()} size="sm" variant="outline">
            <Download aria-hidden="true" size={14} />{copy.install}
          </Button>
        )}
        <Button
          aria-label={copy.dismiss}
          onClick={() => setDismissed(true)}
          size="sm"
          variant="ghost"
        >
          <X aria-hidden="true" size={15} />
        </Button>
      </div>
    </aside>
  )
}
