# SafeCircle Security Specification

## 1. Data Invariants
1. User PII (`users/{userId}`) is strictly owner-only; no other user can read or list another user's email, phone number, or privacy settings.
2. Family circle membership (`familyGroups/{groupId}/members/{memberUid}`) is consent-first: only `memberUid == request.auth.uid` can enable, disable, or update their own location sharing state or coordinates. Group admins cannot secretly turn on tracking for another member.
3. Joining a `familyGroups/{groupId}` requires a valid active `familyInvitations/{inviteCode}` matching the group and atomic creation of the caller's own `members/{uid}` document (`existsAfter`) with `role == 'member'`.
4. All document IDs are hardened via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. All string fields enforce explicit `.size()` bounds and all arrays enforce bounded `.size() <= 25`.
6. Terminal states on `journeys` (`arrived`, `ended`) and `sosAlerts` (`resolved`, `cancelled`) lock further updates.
7. Server-authoritative timestamps (`request.time`) are enforced on `createdAt`/`startedAt`/`activatedAt`/`joinedAt`/`recordedAt` and `updatedAt`.
8. Safe Zone entry/exit logs (`safeZoneHistory/{eventId}`) are strictly owner-only, immutable (`allow update: if false`), and require an existing parent `safeZones/{zoneId}` owned by `request.auth.uid`.
9. Device battery usage samples (`batteryHistory/{sampleId}`) are strictly owner-only (`userId == request.auth.uid`), bounded (`0 <= level <= 100`), server-timestamped (`recordedAt == request.time`), and immutable (`allow update: if false`).

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on User Profile**: Signed-in User A tries to create `/users/userB` with `uid: "userB"`.
2. **Ghost Field / Shadow Update**: User A tries to update `/users/userA` with an extra undeclared key `isAdmin: true`.
3. **Unverified Email Write**: A user with `request.auth.token.email_verified == false` tries to create a `safeZones` document.
4. **Blanket List Scraping**: User A tries to list all `/users` or `/familyInvitations` or `/familyGroups` without matching ownership/membership.
5. **Secret Tracking Bypass**: Group admin User A tries to update `/familyGroups/g1/members/userB` to set `sharingEnabled: true`.
6. **Self-Assigned Admin on Join**: User B tries to join `/familyGroups/g1/members/userB` with `role: "admin"` when `createdBy != userB`.
7. **Invite-Free Group Join**: User B tries to append themselves to `familyGroups/g1.memberUids` without an active `familyInvitations` document or without creating `members/userB`.
8. **ID Poisoning**: User A tries to create `/safeZones/` with a 500-character ID or invalid characters (`../admin`).
9. **Terminal State Violation**: User A tries to update a `journeys/{id}` document whose `status` is already `'arrived'` back to `'active'`.
10. **SOS Tampering by Viewer**: Family viewer User B tries to resolve or rewrite the `message` of User A's `sosAlerts/{id}` instead of only adding their UID to `acknowledgedBy`.
11. **Timestamp Forgery**: User A tries to create a `safeZones` or `safeZoneHistory` doc with a backdated timestamp instead of `request.time`.
12. **Cross-Owner Contact & Zone History Access**: User B tries to read, forge against User A's `zoneId`, or delete `/emergencyContacts/{contactId}` or `/safeZoneHistory/{eventId}` owned by User A.
