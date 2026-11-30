# Architecture

```mermaid
flowchart TB
    U[Merchant] --> W[React PWA]
    W --> G[Authentication and workspace guards]
    G --> A[Firebase Authentication]
    G --> F[(Firestore: owner-scoped metadata)]
    G --> D[(Dexie: local financial records)]
    W --> P[AI privacy policy]
    P --> L[Firebase AI Logic: on-device Gemini]
    P -->|Non-sensitive education with consent| C[Firebase AI Logic: cloud Gemini]
    W --> K[Firebase App Check]
    K --> C
    D --> R[Local analytics, PDF, CSV and JSON]
    H[Firebase Hosting] --> W
```

## Data boundaries

Firestore stores profiles at `users/{uid}`, businesses at `users/{uid}/businesses/{businessId}`, and preferences at `users/{uid}/preferences/settings`. Rules enforce ownership, schema constraints and server timestamps; onboarding requires a matching owned business. Unknown and financial transaction collections are denied.

Dexie stores financial records scoped by UID and business ID. Workspace hydration retrieves authorized business metadata and maintains a local cache; it does not synchronize the ledger. Demo data uses a separate localStorage repository.

## AI pipeline

Private text and receipt contents pass through the policy gate before model calls. `ONLY_ON_DEVICE` is mandatory, with SDK source verification, schema validation, editable proposals and explicit confirmation. Atomic local batches and idempotency metadata protect against repeated saves. Receipt images are held in memory only; JPEG/PNG input is validated. Manual entry remains available.

Private coach requests use a deterministic 30-day summary and local inference. Cloud-capable education uses predefined prompts and fresh request-specific consent. No private conversation history is automatically exported.

## Financial engine

Amounts use integer minor units: MAD/EUR/USD use two decimal places; XAF/XOF use zero. Aggregations separate currencies. Business-local dates use validated IANA timezones. Legacy Africa/Rabat is normalized to Africa/Casablanca. PDF, CSV and JSON exports are generated locally.

## PWA

The production build generates a static service worker and offline shell. Firebase requests, financial exports and private AI requests are not cached. Authentication guards remain active. Offline cold-start capability must be tested on the target browser.
