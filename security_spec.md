# Security Specification — Puzzles & Mini Games Platform

## 1. Data Invariants
1. **Strict PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/info`, never in `/users/{userId}` or `/gameEvents`. Only the document owner or a verified Admin can read `/users/{userId}/private/info`.
2. **Zero Self-Escalation**: Normal users cannot create or modify `/admins/{uid}` or change `status` to anything other than `'active'` on user creation. Only verified Admins can toggle user `status` (`active` / `disabled`), and only the Super Admin (`chinesevideo662@gmail.com`) can manage `/admins/{uid}`.
3. **Immutable Analytics & Reward Ledgers**: `/gameEvents/{eventId}`, `/rewardTransactions/{txId}`, and `/adminActivityLogs/{logId}` are append-only (`allow update, delete: if false` for users; immutable audit logs). Unique document IDs prevent duplicate reward transaction processing.
4. **Temporal & Identity Integrity**: Every created document must bind `uid == request.auth.uid` and `createdAt == request.time`. Updates preserve `uid` and `createdAt` immutability.
5. **Private Admin Portal Isolation**: All collection-wide `list` queries on `/users`, `/appSessions`, `/gameEvents`, `/adminActivityLogs`, and `/deletionRequests` are strictly restricted to verified admins (`isAdmin()`), or scoped to `resource.data.uid == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/users/fake` with `request.auth == null`.
2. **Unverified Email Spoof**: Creating `/admins/attacker` with `email == 'chinesevideo662@gmail.com'` and `email_verified == false`.
3. **Self-Admin Escalation**: Normal signed-in user attempting `setDoc('/admins/' + uid, { role: 'super_admin' })`.
4. **Shadow Field Injection**: Creating `/users/{uid}` with an undeclared ghost field `{ isVerified: true }` or `{ role: 'admin' }`.
5. **Identity Spoofing**: User A creating `/gameEvents/e1` with `uid: 'userB'`.
6. **Disabled Account Bypass**: Normal user attempting to create `/users/{uid}` directly with `status: 'disabled'` or modify `status` on update.
7. **PII Scraping**: User A calling `getDoc('/users/userB/private/info')`.
8. **Analytics Scraping**: Normal user calling `getDocs(collection(db, 'gameEvents'))` without `where('uid', '==', auth.uid)`.
9. **Reward Replay / Tampering**: User attempting `updateDoc('/rewardTransactions/tx1', { amount: 999999 })`.
10. **ID Poisoning**: Creating `/appSessions/<200-char-invalid-id>` containing spaces or special characters.
11. **Timestamp Forgery**: Creating `/gameEvents/e1` with a backdated client timestamp instead of `request.time`.
12. **Terminal Session Mutation**: Mutating an `ended` `/appSessions/{sessionId}` back to `active` as a normal user.
