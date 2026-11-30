# CreditBridge AI

**Your business. Your data. Your financial future.**

Privacy-first financial tools for microentrepreneurs and small merchants, with a focus on African markets.

[Live application](https://creditbridge-ai.web.app) · [Explore the demo](https://creditbridge-ai.web.app/demo/dashboard) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md)

## The problem

Small merchants often manage daily sales and expenses through informal notes and receipts. Turning those records into useful financial documentation can be difficult, particularly with intermittent connectivity or concerns about sharing sensitive business information.

## Our solution

CreditBridge AI combines local financial recordkeeping with Firebase AI Logic hybrid inference. Merchants can turn natural-language notes into reviewed transactions, understand cash flow and prepare portable financial reports without uploading their financial ledger.

## Key features

| Feature | Purpose |
|---|---|
| Smart Capture | Extract transaction proposals from text and supported receipt images on-device; review before saving. |
| Financial Coach | Private on-device guidance and consent-gated cloud education. |
| Dashboard and analytics | Understand income, expenses and cash flow by currency and period. |
| Financial Passport | Generate a local PDF of self-reported records and documentation-readiness checks. |
| Loan simulator | Compare fixed-rate repayment scenarios, fees and amortization schedules. |
| Financial planning | Local budgets, goals, receivables, payables and reminders (preview features). |
| Privacy Center | Local CSV and JSON export, validated backup restoration and privacy controls. |
| PWA | Installable application shell with offline support, subject to browser and authentication state. |

English and French interfaces, light and dark themes, and an isolated synthetic demo are available.

## Hybrid AI: privacy determines routing

```mermaid
flowchart TD
    U[User request] --> P{Privacy policy}
    P -->|Private financial input| L[Firebase AI Logic: ONLY_ON_DEVICE]
    L --> S{SDK confirms on-device source?}
    S -->|Yes| V[Validate and review output]
    S -->|No or unavailable| M[Manual alternative]
    V -->|Confirmed transaction| D[(Local IndexedDB)]
    P -->|Predefined non-sensitive education| C{Request-specific consent}
    C -->|Granted| H[Firebase AI Logic: cloud-capable inference]
    C -->|Declined| N[No cloud request]
```

Sensitive financial input cannot fall back to cloud inference, even with consent. The app reports the inference source only when supplied by the SDK. Cloud education accepts predefined non-sensitive prompts, not arbitrary private records. See [architecture](docs/ARCHITECTURE.md) for details.

## Technology stack

React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router, Firebase Web SDK 13, Firebase Authentication, Cloud Firestore, Firebase App Check (reCAPTCHA Enterprise / Fraud Defense), Firebase AI Logic, Firebase Hosting, Dexie/IndexedDB, Zod, Recharts, jsPDF, Papa Parse and Oxlint.

## Getting started

Prerequisites: Node.js 22.12+ (a current supported Node release with TypeScript stripping is recommended), npm, and a configured Firebase project. Java and Firebase CLI are required for emulator tests.

```bash
git clone https://github.com/AristideBiakginbo/creditbridge-ai.git
cd creditbridge-ai
npm ci
```

Copy `.env.example` to `.env.local` without overwriting existing configuration. Supply your Firebase web configuration and registered public reCAPTCHA Enterprise site key. Store a registered development-only App Check debug token in `.env.development.local`. Never commit or disclose it.

```bash
npm run dev
```

See [deployment instructions](docs/DEPLOYMENT.md) for Firebase configuration.

## Validation

The release preparation run reported 69 passing application tests and six passing Firestore emulator tests, with no failures. Build and lint passed; npm audit reported zero known vulnerabilities at the time of the run.

```bash
npm run lint
npm test
npm run test:rules
npm run build
npm audit
```

See [testing](docs/TESTING.md) for scope and limitations. Automated tests are not a security certification.

## Repository structure

```text
src/app/          Layouts, providers and route guards
src/features/     Product pages and workflows
src/lib/ai/       Hybrid inference and privacy policy
src/lib/db/       Local database and repositories
src/lib/finance/  Deterministic financial calculations
src/lib/backup/   Local backup and restoration
src/lib/reports/  PDF generation
src/demo/         Isolated synthetic workspace
public/           Branding and PWA manifest
tests/           Automated tests
docs/            Technical documentation
```

## Limitations and responsible use

- On-device inference depends on browser, hardware, model download and supported input capabilities. Receipt inference requires compatible desktop Chrome (139+ as documented for this implementation).
- Offline access depends on cached application resources, local model availability and existing authentication/workspace state. First-time offline sign-in is not guaranteed.
- Financial records are local to the browser origin, profile and device. IndexedDB and JSON backups are not encrypted by this application. Keep backups secure.
- The ledger is a cash-flow register, not full accrual accounting. Avoid double-counting payments for previously recorded sales.
- Financial Passport records are self-reported and unaudited. Readiness checks are not credit scores; loan simulations do not determine affordability or eligibility.
- App Check token acquisition does not establish server-side enforcement. Production settings must be verified separately.

## Hackathon

Built for #BuildHybridAI 2026 to explore how local and cloud intelligence can support financial inclusion while respecting sensitive business data. The intended impact is improved recordkeeping and financial understanding; real-world outcomes have not yet been measured.

[Demo recording guide](docs/DEMO.md)

## License

Apache 2.0 — see [LICENSE](LICENSE).
