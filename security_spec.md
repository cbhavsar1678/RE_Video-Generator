# Firestore Security Specification

## 1. Data Invariants
1. **Single-Owner Private Projects**: Every document in `/projects/{projectId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == resource.data.ownerId`.
2. **Strict Schema Enforcement**: Every write (`create` and `update`) is validated by `isValidProject(incoming())` checking exact required keys, allowed keys, string lengths, numeric ranges, enum allowlists, and bounded `mediaItems` list size (`<= 24`).
3. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` can never change on update. `createdAt == request.time` on create; `updatedAt == request.time` on both create and update.
4. **No Oversized Payloads / ID Poisoning**: Document IDs must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars. Every string field has an explicit `.size()` bound.
5. **No Client-Delegated Listing**: `allow list` explicitly checks `resource.data.ownerId == request.auth.uid`, rejecting unscoped collection scrapes.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous `get` on `/projects/proj_1`.
2. **Unauthenticated Create**: Anonymous `setDoc` on `/projects/proj_1`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creating `/projects/proj_1`.
4. **Identity Spoofing on Create**: User `alice` creating a project with `ownerId: "bob"`.
5. **Cross-Owner Read**: User `alice` reading `bob`'s project `/projects/bob_proj`.
6. **Cross-Owner Delete**: User `alice` deleting `bob`'s project `/projects/bob_proj`.
7. **Shadow / Ghost Field Injection**: Owner adding extra field `isAdmin: true` on create or update.
8. **Immutable Field Tampering**: Owner attempting to change `ownerId` or `createdAt` on update.
9. **Client-Forged Timestamp**: Owner creating or updating with a past client timestamp instead of `request.time`.
10. **ID Poisoning**: Owner writing to `/projects/bad$id!with/symbols` or a 200-char ID.
11. **Value & Size Poisoning**: Owner submitting a 2,000-char `voiceoverScript` (limit 800) or `mediaItems` array with 30 entries (limit 24) or invalid `aspectRatio: "4:3"`.
12. **Unscoped List Scrape**: User `alice` running `getDocs(collection(db, "projects"))` without `where("ownerId", "==", "alice")`.
