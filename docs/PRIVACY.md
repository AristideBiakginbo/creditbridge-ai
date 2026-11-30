# Privacy and security

| Data | Destination |
|---|---|
| Account identity | Firebase Authentication |
| Business profile and preferences | Owner-scoped Firestore |
| Transactions, budgets, goals and obligations | Local IndexedDB |
| Private financial prompts and receipt images | On-device inference only |
| Predefined educational prompts | Cloud-capable inference only with fresh consent |
| PDF, CSV and JSON exports | Local device |

Private inference results are discarded unless the SDK confirms an on-device source. Consent cannot override the private-data restriction. The demo is isolated from authenticated records.

## Backup and restore

Versioned JSON backups contain active-business financial records and related entities. Restore validates schemas and relationships, checks scope, remaps imported ownership identifiers to the authorized destination, preserves existing duplicates and uses atomic local writes. Demo records are excluded. Coach history is session-only and not automatically included.

Backups are unencrypted. IndexedDB is not an encrypted vault. Browser storage eviction, shared devices, private browsing and device loss are risks. Users should protect exported files and maintain secure backups.

## Operational security

App Check uses reCAPTCHA Enterprise (Fraud Defense) in production and a registered debug token only in approved local development. Never publish debug tokens, service account credentials or private records. Verify enforcement separately in Firebase Console. The tested Firestore rules are not an exhaustive security audit.

Financial Passport is self-reported documentation, not a certified report. No automated credit eligibility decisions or credit scores are produced.
