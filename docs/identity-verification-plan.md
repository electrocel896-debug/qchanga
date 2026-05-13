# QCHANGA Identity Verification Plan

## Recommended provider

Primary target: SID / RENAPER, if QCHANGA can complete the institutional onboarding.

Reason: it validates Argentine identity directly against RENAPER with DNI document capture, facial biometrics and proof of life. It is the best fit for a local trust requirement, but it requires formal access and personal data compliance.

Fast commercial fallback: Sumsub.

Reason: it has SDK/API flows for document verification, liveness and face match, and documents Argentina non-document identity verification using DNI, gender and selfie against a government source. It can be used while SID access is negotiated.

## Architecture

Mobile app:
- Collects basic registration data.
- Uploads DNI front, DNI back and selfie/liveness media to private Firebase Storage.
- Calls the QCHANGA backend to create/refresh KYC sessions.
- Never calls RENAPER/KYC provider directly.

Backend:
- Owns provider API keys.
- Creates KYC sessions.
- Sends document/selfie data or signed storage URLs to the provider.
- Receives provider webhooks.
- Writes only normalized decision fields to `users/{userId}`.

Firestore user fields:
- `kycProvider`
- `kycSessionId`
- `kycStatus`
- `kycScore`
- `verificationStatus`
- `isIdentityVerified`
- `canWork`
- `canPostJobs`
- `rejectionReason`

Decision rules:
- Approved: `verificationStatus: "approved"`, `isIdentityVerified: true`, `canWork: true`, `canPostJobs: true`.
- Rejected: `verificationStatus: "rejected"`, `isIdentityVerified: false`, `canWork: false`, `canPostJobs: false`, generic `rejectionReason`.
- Pending/review: keep all sensitive actions blocked.

Manual fallback:
- Keep admin review only for internal/dev incidents or provider outage.
- Production approval should come from KYC webhook/result, not from typed DNI alone.

## Provider input data

Common minimum:
- user id / external applicant id
- email
- full name
- DNI number
- gender if required by provider/government lookup
- DNI front image
- DNI back image
- selfie/liveness capture
- explicit consent timestamp/version

Provider output to persist:
- provider name
- provider session/applicant id
- status
- score/confidence
- document validity result
- face match result
- liveness result
- generic rejection reason

Do not persist public copies of private images or raw provider payloads in the client-readable user document.
