import { LoaderCircle, RefreshCw, LogOut } from 'lucide-react'
import { useAuth } from '../providers/useAuth'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'

export function RouteProfileLoading() {
  return (
    <main aria-live="polite" className="grid min-h-[50vh] place-items-center px-5 text-foreground">
      <div className="text-center">
        <LoaderCircle aria-hidden="true" className="mx-auto animate-spin text-primary" size={28} />
        <p className="mt-3 text-sm font-medium text-muted-foreground">
          Loading account profile…
        </p>
      </div>
    </main>
  )
}

export function RouteProfileError() {
  const { refreshProfile, signOut } = useAuth()

  return (
    <main className="mx-auto grid min-h-[50vh] max-w-lg place-items-center px-4 py-10">
      <Card className="w-full p-5 text-center sm:p-6">
        <h1 className="font-display text-xl font-extrabold text-foreground">
          The account profile could not be loaded
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Check your connection and retry. No account or financial records will be changed.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={() => void refreshProfile()} variant="primary">
            <RefreshCw aria-hidden="true" size={15} />
            Retry
          </Button>
          <Button onClick={() => void signOut()} variant="outline">
            <LogOut aria-hidden="true" size={15} />
            Sign out
          </Button>
        </div>
      </Card>
    </main>
  )
}
