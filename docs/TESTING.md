# Testing and release validation

| Check | Reported release preparation result |
|---|---|
| Application tests | 69 passed, 0 failed; 6 emulator cases skipped |
| Separate Firestore emulator suite | 6 passed, 0 failed |
| Build and lint | Passed |
| npm audit and production-only audit | 0 known vulnerabilities reported |
| Git diff check | Passed |

These results describe the reported release preparation run, not a new independent execution.

```bash
npm test
npm run test:rules
npm run lint
npm run build
npm audit
npm audit --omit=dev
```

The rules suite uses `demo-creditbridge-rules`, not the production database. Java and Firebase CLI are required.

Coverage includes AI policy and consent, structured output, financial arithmetic, currency precision, timezone boundaries, local persistence and isolation, batch idempotency, duplicate detection, CSV safety, loan amortization, readiness checks, route policy, workspace hydration, backup validation and atomic restore. Rules tests cover anonymous and cross-account denial, schema and timestamp constraints, onboarding and disabled financial cloud sync.

## Manual acceptance checklist

- Login and recover an active business on a fresh browser origin.
- Verify App Check token exchange and console enforcement separately.
- Capture synthetic text and a supported receipt; confirm actual SDK source and review before save.
- Repeat private capture offline after model availability is established.
- Test predefined cloud education with consent and cancellation.
- Verify financial totals, PDF, CSV, JSON restore and duplicate prevention.
- Verify PWA install, updates, offline navigation, responsive layout and both languages/themes.

Production hosting was reported deployed and earlier App Check errors disappeared after key alignment. Individual production acceptance results are not independently recorded here. A large-bundle warning remains a performance improvement opportunity.
