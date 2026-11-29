import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('production backup picker uses a visible native file input', async () => {
  const page = await readFile(
    new URL('../src/features/privacy/PrivacyCenterPage.tsx', import.meta.url),
    'utf8',
  )
  assert.match(page, /id="creditbridge-backup-file"/)
  assert.match(page, /type="file"/)
  assert.match(page, /accept="\.json,application\/json"/)
  assert.doesNotMatch(page, /className="sr-only"[\s\S]*type="file"/)
})

test('PWA registration avoids stale HTTP cache and service worker cache names are versioned', async () => {
  const controls = await readFile(
    new URL('../src/components/common/PwaControls.tsx', import.meta.url),
    'utf8',
  )
  assert.match(controls, /updateViaCache:\s*'none'/)

  const vite = await readFile(
    new URL('../vite.config.ts', import.meta.url),
    'utf8',
  )
  assert.match(vite, /CACHE_FORMAT_VERSION\s*=/)
  assert.match(vite, /skipWaiting/)
  assert.match(vite, /caches\.delete/)
})
