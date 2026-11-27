# Security Specification — Depto Orlando - Súper y Menús

## 1. Data Invariants

1. **Master Gate**: Every read or write inside `/households/{householdId}/modules/{moduleId}` or `/households/{householdId}/members/{memberId}` MUST verify via `get()` on `/households/{householdId}` that `request.auth.uid` is present in `memberUids`. Revoking a UID from `memberUids` immediately severs all subcollection access.
2. **Email Verification**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **No PII Leaks**: `/users/{userId}` is strictly private (`request.auth.uid == userId`). No user emails, phone numbers, or addresses are stored in `/households` or `/modules`.
4. **No Collection Scraping**: `allow list` is explicitly denied (`false`) on `/users`, `/joinCodes`, `/households/{id}/members`, and `/households/{id}/modules`. On `/households`, `allow list` strictly enforces `request.auth.uid in resource.data.memberUids` with zero `get()`/`exists()` calls.
5. **Strict Bounds & Path Hardening**: Every single-doc path variable is checked with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars). Every string and array enforces explicit `.size()` limits (`memberUids <= 6`, `items <= 150`).
6. **Temporal & Ownership Immutability**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update. `ownerId` and `householdId` are immutable after creation.
7. **Join Integrity**: A non-member can ONLY add themselves to `household.memberUids` if their payload supplies the exact existing `joinCode`, preserves all existing members, increments `memberUids.size()` by exactly 1, stays `<= 6`, and modifies ONLY `['memberUids', 'updatedAt']`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Unverified Email Spoof**: Authenticated user with `email_verified: false` attempts to create `/households/h1`.
2. **Ghost/Shadow Field Injection**: Household owner attempts to create `/households/h1` with extra field `isAdmin: true`.
3. **Owner Identity Spoofing**: User `uidA` attempts to create `/households/h1` with `ownerId: "uidB"`.
4. **Path ID Poisoning**: User attempts to create `/households/../../evil$id` or a 300-character document ID.
5. **Backdated Timestamp Forgery**: User creates `/households/h1` with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
6. **Unauthorized Join Code Brute-Force Listing**: User attempts `list` query on `/joinCodes`.
7. **Wrong Join Code Hijack**: Outsider `uidOutsider` attempts to update `/households/h1` adding `uidOutsider` to `memberUids` while modifying `joinCode` or supplying wrong `joinCode`.
8. **Member List Overwrite (Evicting Owner)**: Outsider joins `/households/h1` and replaces `memberUids` with `[uidOutsider]`, dropping `uidOwner`.
9. **Cross-User Profile Read (PII/Preference Leak)**: `uidA` attempts `get` on `/users/uidB`.
10. **Self-Assigned Owner Role in Subcollection**: Regular member `uidB` attempts to create `/households/h1/members/uidB` with `role: "owner"`.
11. **Oversized Array Resource Exhaustion (Denial of Wallet)**: Member attempts to write 200 items into `/households/h1/modules/shopping` (exceeds max 150).
12. **Immutability Breach / Value Poisoning**: Member attempts to update `/households/h1/modules/shopping` changing `householdId` or setting `items` to a non-list string.
