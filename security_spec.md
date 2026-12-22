# Firestore Security Specification

## 1. Data Invariants
- Every user document at `/users/{userId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
- `trialStartedAt` and `trialEndsAt` are bound to `request.time` and `request.time + duration.value(7, 'd')` on creation and remain strictly immutable afterwards.
- Every appointment at `/users/{userId}/appts/{apptId}` requires an existing parent `/users/{userId}` document (`exists(...)` Master Gate) and `ownerId == userId == request.auth.uid`.
- All strings enforce explicit `.size()` boundaries matching `firebase-blueprint.json`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/u1` -> PERMISSION_DENIED
2. Cross-user read of `/users/u2` by `u1` -> PERMISSION_DENIED
3. Unverified email (`email_verified == false`) creating `/users/u1` -> PERMISSION_DENIED
4. Tampered `trialEndsAt` set to +365 days on `/users/u1` create -> PERMISSION_DENIED
5. Updating immutable `trialEndsAt` or `planStatus` on `/users/u1` -> PERMISSION_DENIED
6. Shadow field (`isAdmin: true`) injected on `/users/u1` create -> PERMISSION_DENIED
7. Oversized `userId` path (>128 chars) -> PERMISSION_DENIED
8. Creating `/users/u1/appts/a1` when parent `/users/u1` does not exist -> PERMISSION_DENIED
9. Spoofed `ownerId: "u2"` inside `/users/u1/appts/a1` -> PERMISSION_DENIED
10. Invalid `status: "gratis"` in `/users/u1/appts/a1` -> PERMISSION_DENIED
11. Oversized `obs` (>2000 chars) in `/users/u1/appts/a1` -> PERMISSION_DENIED
12. Cross-user list query on `/users/u2/appts` by `u1` -> PERMISSION_DENIED
