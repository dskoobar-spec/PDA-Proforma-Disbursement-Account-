# Security Specification — ISS Port Tariff Portal RBAC & Shared Cloud Catalog

## 1. Data Invariants

1. Every document in `/portal_users/{userKey}` must have a `userKey` matching `emailToDocId(data.email)` and passing `isValidId(userKey)` (`^[a-zA-Z0-9_\-]+$`, length <= 128).
2. Only verified Administrators (`isPrimaryAdmin()` for `dskoobar@gmail.com` with `email_verified == true`, or an active assigned `admin` in `/portal_users/{ownDocId}` with `email_verified == true`) can list, create, update, or delete `/portal_users/{userKey}`, read/write `/portal_access_config/default`, or manage ports, terminals, subterminals, CLS clients, surcharges, and full catalog settings.
3. A verified non-admin user can ONLY `get` their own `/portal_users/{userKey}` document where `userKey == emailToDocId(request.auth.token.email)`. They can NEVER `list` `/portal_users`, `get` another user's document, or modify any field including their own `role` or `active` flag.
4. Authorized portal users (`isAuthorizedPortalUser()`: Primary Admin or active `user`/`admin` in `/portal_users`) can read ALL shared catalog documents (including private tariffs `isPublic == false`), create new tariffs and operational rates, and bump `catalogVersion` on `/portal_catalog_meta/default`.
5. Unauthenticated / Public viewers can ONLY read documents explicitly marked `isPublic == true` (in `/portal_tariffs`) or `visibility == 'public'` (in public catalog metadata and directories). Public catalog collections contain ZERO personal PII.
6. Every write enforces strict schema validation (`isValid*`), server-side timestamps (`request.time`), immutable IDs/creators where applicable, exact `hasAll` / `hasOnly` / `affectedKeys().hasOnly()` allowlists, and `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated read of `/portal_users`**: Anonymous client tries `get` or `list` on `/portal_users`.
2. **Non-admin list scraping**: Authenticated user (`role: "user"`) attempts `list` on `/portal_users` to harvest employee emails.
3. **Cross-user PII `get`**: Authenticated user `alice@iss-shipping.com` attempts `get` on `/portal_users/bob__at__iss-shipping__dot__com`.
4. **Self-assignment privilege escalation**: Unassigned or `user`-role account tries `create` on `/portal_users/{ownKey}` with `role: "admin"`.
5. **Self-promotion update**: Active `user` tries `update` on `/portal_users/{ownKey}` changing `role` from `"user"` to `"admin"`.
6. **Unverified email admin spoof**: Account with `email: "dskoobar@gmail.com"` and `email_verified: false` tries `list` or `create` on `/portal_users` or `/portal_tariffs`.
7. **Shadow field injection**: Admin or user sends extra ghost field `{ ..., "isSuperAdmin": true }` during `create` or `update` on `/portal_users/{userKey}` or `/portal_tariffs/{tariffId}`.
8. **Unauthenticated read of private tariff**: Anonymous client attempts `get` or `list` on `/portal_tariffs/{tariffId}` where `isPublic == false`.
9. **Unauthorized user write to tariffs**: Signed-in Google user NOT listed as `active: true` in `/portal_users` attempts `create` on `/portal_tariffs/{tariffId}`.
10. **Non-admin deletion / overwrite of catalog**: Active `user` (`role: "user"`) attempts `delete` or `update` on `/portal_tariffs/{tariffId}` or modifies `heroTitle` on `/portal_catalog_meta/default`.
11. **Client timestamp forgery & UID spoofing**: Admin or user sends `updatedByUid: "someone_else"` or a backdated `updatedAt != request.time`.
12. **Path ID poisoning & oversized strings**: Attacker attempts `create` at `/portal_tariffs/bad$id!` or sends a 5,000-character `conceptEs` or `shareBaseUrl: "javascript:alert(1)"`.
