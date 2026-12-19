# DigiLocker / MeriPehchaan OAuth 2.0 Creator KYC — Development Setup

This guide covers local development configuration for **Creator Aadhaar KYC via DigiLocker / MeriPehchaan OAuth 2.0 + PKCE (S256)** on the AskMe website (`ask_me_frontend` + `ask_me_backend`).

> **Scope:** Website Creator KYC only. React Native mobile app code, Live Feed APIs, Admin KYC, and Step 3 Bank Penny Drop verification remain unchanged. PAN verification and manual Cashfree Aadhaar OTP verification are commented out / removed from this Creator KYC workflow.

---

## 1. Environment Variables (`ask_me_backend/.env`)

Configure the following backend-only variables in `ask_me_backend/.env` (see also `ask_me_backend/.env.example`):

```env
DIGILOCKER_CLIENT_ID=<your_meripehchaan_client_id>
DIGILOCKER_CLIENT_SECRET=<your_meripehchaan_client_secret>
DIGILOCKER_REDIRECT_URI=https://api.ask-me.live/api/v1/creator/kyc/digilocker/callback
DIGILOCKER_AUTH_URL=https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize
DIGILOCKER_TOKEN_URL=https://digilocker.meripehchaan.gov.in/public/oauth2/2/token
DIGILOCKER_USER_URL=https://digilocker.meripehchaan.gov.in/public/oauth2/1/user
DIGILOCKER_JWKS_URL=https://digilocker.meripehchaan.gov.in/public/oauth2/jwks
DIGILOCKER_ISSUER=https://digilocker.meripehchaan.gov.in
DIGILOCKER_SCOPE=openid
DIGILOCKER_ENV=development
DIGILOCKER_AUTH_ACR_PARAM=aadhaar
DIGILOCKER_REQUIRED_ACR=Aadhaar Verified,aadhaar,urn:meripehchaan:acr:aadhaar
FRONTEND_URL=http://localhost:3000
OAUTH_ENCRYPTION_KEY=<64_char_hex_key>
```

> **Security:** Never expose `DIGILOCKER_CLIENT_SECRET` or `OAUTH_ENCRYPTION_KEY` in Next.js `NEXT_PUBLIC_*` environment variables.

---

## 2. Database Migration

Run the migration script locally to create `"Abhishek".digilocker_verifications`:

```bash
cd ask_me_backend
node src/migrations/add_digilocker_verifications.js
```

Table `"Abhishek".digilocker_verifications` stores:
- One-time `state` and `transaction_uuid`
- AES-256-GCM encrypted PKCE `code_verifier_encrypted`
- `consent_accepted` & `consent_accepted_at`
- `status` (`initiated`, `pending`, `verified`, `failed`, `cancelled`, `expired`), `consumed_at`, `expires_at`
- Verified `acr_value`, `amr_value`, `id_token_sub`
- Permitted sanitized attributes in `verified_attributes` JSONB (`name`, `dob`, `gender`, `digilockerId`, `eaadhaar`, masked `maskedAadhaar`) — **never** full 12-digit Aadhaar numbers or OAuth access/ID tokens.

---

## 3. API Endpoints

Mounted in `src/app.js` at `/api/v1/creator/kyc/digilocker`:

1. `POST /api/v1/creator/kyc/digilocker/initiate` (`protect`, `authorize('creator')`)
   - Body: `{ "consentAccepted": true }`
   - Generates cryptographic `state` and PKCE S256 (`code_verifier` + `code_challenge`).
   - Returns `{ transactionUuid, authorizationUrl, expiresAt }`.

2. `GET /api/v1/creator/kyc/digilocker/callback`
   - Validates and atomically consumes one-time `state` (`SELECT ... FOR UPDATE`).
   - Handles provider `error` / `access_denied` cancellation and expired transactions.
   - Exchanges `code` + `code_verifier` + `client_id` + `client_secret` via `POST /public/oauth2/2/token`.
   - Verifies RS256 ID Token signature against MeriPehchaan JWKS (`/public/oauth2/jwks`), plus `iss`, `aud`, `exp`, and Aadhaar `acr`/`amr` claims.
   - Fetches permitted user attributes via `GET /public/oauth2/1/user`.
   - Redirects browser to `${FRONTEND_URL}/creators/kyc?verification=digilocker&tx=<uuid>&result=<status>` (without tokens/secrets in query params).

3. `GET /api/v1/creator/kyc/digilocker/status` (`protect`, `authorize('creator')`)
   - Optional `?tx=<transaction_uuid>` (strictly checks `creator_id` ownership; returns `403` on cross-Creator access).
   - Returns `{ verified, status, transactionUuid, provider, verifiedAt, attributes, errorCode, errorMessage }`.

Website routes supported:
- `/creators/kyc` (primary route; handles `?verification=digilocker&tx=...&result=...` by querying `GET /status` from backend)
- `/creator/kyc` (redirects to `/creators/kyc` preserving query parameters)

---

## 4. Official MeriPehchaan Discovery & Uncertainties

Verified from `https://digilocker.meripehchaan.gov.in/.well-known/openid-configuration`:
- `issuer`: `https://digilocker.meripehchaan.gov.in`
- `authorization_endpoint`: `https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize`
- `token_endpoint`: `https://digilocker.meripehchaan.gov.in/public/oauth2/2/token`
- `userinfo_endpoint`: `https://digilocker.meripehchaan.gov.in/public/oauth2/1/user`
- `jwks_uri`: `https://digilocker.meripehchaan.gov.in/public/oauth2/jwks` (`RS256` active; JWE `RSA-OAEP-256` also listed as supported)
- `scopes_supported`: `["openid"]`

**Unpublished in `.well-known/openid-configuration` (verify against live sandbox callback once `DIGILOCKER_CLIENT_ID` / `DIGILOCKER_CLIENT_SECRET` are provisioned):**
1. Exact `acr` string returned in the live `id_token` (currently configurable via `DIGILOCKER_AUTH_ACR_PARAM` and `DIGILOCKER_REQUIRED_ACR`).
2. Exact field names returned by `/public/oauth2/1/user` for masked Aadhaar (`uid` / `maskedAadhaar`) and whether your MeriPehchaan app returns signed JWS (`RS256`) or encrypted JWE `id_token`s.
