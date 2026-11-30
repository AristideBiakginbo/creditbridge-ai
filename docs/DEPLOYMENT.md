# Setup and deployment

## Firebase configuration

Use a Firebase project you control. Register a web application, enable Email/Password and Google Authentication, configure authorized domains, provision Firestore Standard / Native, and enable Firebase AI Logic. Register App Check with a score-based reCAPTCHA Enterprise key from the same project. The public site key in the client must match the App Check registration. Authorize the production hostnames on that key. Verify API availability, quotas and enforcement in the console.

## Environment

Copy `.env.example` to `.env.local` and fill in:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_RECAPTCHA_SITE_KEY`

For development only, configure `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` in `.env.development.local`. Do not expose the token or use it in production. Firebase web configuration is public client configuration, not an authorization secret.

## Commands

```bash
npm ci
npm run dev
npm run build
npm run preview
```

Install Firebase CLI and authenticate. Review `.firebaserc` and `firebase.json` before targeting any project. The original deployment uses `creditbridge-ai` and serves `dist` with SPA rewrites.

```bash
firebase login
firebase use
npm run build
firebase deploy --only hosting --project YOUR_PROJECT_ID
```

For a new project, review and test rules before explicitly deploying them with `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. Hosting-only deployment does not change database rules.

## Post-deployment

Verify deep links, login, workspace hydration, App Check token exchange, SDK-reported local and cloud inference, backup restore, PWA updates and offline behavior. Do not clear browser storage containing financial records. Localhost and hosted origins have separate IndexedDB stores; transfer synthetic records through backup/restore when needed.
