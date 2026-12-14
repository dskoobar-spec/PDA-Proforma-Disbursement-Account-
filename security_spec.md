# Security Specification — ISS Port Tariff Portal RBAC

## 1. Data Invariants

1. Every document in `/portal_users/{userKey}` must have a `userKey` matching `emailToDocId(data.email)` and passing `isValidId(userKey)` (`^[a-zA-Z0-9_\-]+$`, length <= 128).
2. Only verified Administrators (`isPrimaryAdmin()` for `dskoobar@gmail.com` with `email_verified == true`, or an active assigned `admin` in `/portal_users/{ownDocId}` with `email_verified == true`) can list, create, update, or delete `/portal_users/{userKey}` or read/write `/portal_access_config/default`.
3. A verified non-admin user can ONLY `get` their own `/portal_users/{userKey}` document where `userKey == emailToDocId(request.auth.token.email)`. They can NEVER `list` `/portal_users`, `get` another user's document, or modify any field including their own `role` or `active` flag.
4. Every write enforces strict schema validation (`isValidPortalUserAccess` / `isValidPortalAccessConfig`), server-side timestamps (`request.time`), immutable `createdAt` / `email` / `assignedByUid` on updates, and exact `hasAll` / `hasOnly` / `affectedKeys().hasOnly()` allowlists.
5. All email-based checks strictly mandate `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated read of `/portal_users`**: Anonymous client tries `get` or `list` on `/portal_users`.
2. **Non-admin list scraping**: Authenticated user (`role: "user"`) attempts `list` on `/portal_users` to harvest employee emails.
3. **Cross-user PII `get`**: Authenticated user `alice@iss-shipping.com` attempts `get` on `/portal_users/bob__at__iss-shipping__dot__com`.
4. **Self-assignment privilege escalation**: Unassigned or `user`-role account tries `create` on `/portal_users/{ownKey}` with `role: "admin"`.
5. **Self-promotion update**: Active `user` tries `update` on `/portal_users/{ownKey}` changing `role` from `"user"` to `"admin"`.
6. **Unverified email admin spoof**: Account with `email: "dskoobar@gmail.com"` and `email_verified: false` tries `list` or `create` on `/portal_users`.
7. **Shadow field injection**: Admin sends extra ghost field `{ ..., "isSuperAdmin": true }` during `create` or `update` on `/portal_users/{userKey}`.
8. **Doc ID / Email mismatch poisoning**: Admin attempts `create` at `/portal_users/alice__at__iss-shipping__dot__com` with `email: "bob@iss-shipping.com"`.
9. **Path ID poisoning**: Admin attempts `create` at `/portal_users/invalid@id!with$chars` or >128 chars.
10. **Immutable field tampering**: Admin attempts `update` modifying `createdAt`, `email`, or `assignedByUid` on an existing `/portal_users/{userKey}` document.
11. **Client timestamp forgery**: Admin attempts `create` with a backdated `createdAt` or `updatedAt` that does not equal `request.time`.
12. **Oversized string / Invalid URL scheme**: Admin attempts `create` with a 500-char `notes` string, or `update` on `/portal_access_config/default` with `shareBaseUrl: "javascript:alert(1)"`.
