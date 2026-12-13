# Firestore Security Specification — LedgerPulse SME Financial Intelligence

## Data Invariants
1. **Strict User Isolation**: Every document under `/users/{userId}` and its subcollections (`datasets`, `reminders`, `chatMessages`) is strictly readable and writable ONLY by the authenticated user whose verified `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate**: Subcollection writes (`datasets`, `reminders`, `chatMessages`) verify the parent `/users/{userId}` workspace exists via `exists()`.
3. **Terminal State Locking**: Once a `ReminderRecord` reaches `status == 'sent'`, no further updates are permitted (immutable email audit log).
4. **Temporal & Ownership Immutability**: `ownerId`, `uid`, and `createdAt` cannot be modified after creation, and timestamps must match `request.time`.

## The Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA/reminders/rem1`.
2. Cross-tenant read/list of `/users/userA/datasets` by authenticated `userB`.
3. Spoofed `ownerId`: `userA` creating `/users/userA/reminders/rem1` with `ownerId: "userB"`.
4. Unverified email write: `request.auth.token.email_verified == false` attempting create on `/users/userA`.
5. Shadow field injection: creating a reminder with extra ghost key `isAdmin: true`.
6. Value poisoning: updating `status` on a reminder to `"admin_override"` or a 10KB string.
7. Terminal state bypass: updating `subject` or `status` on a reminder whose existing `status == "sent"`.
8. Resource exhaustion ID poisoning: creating `/users/userA/datasets/<1500-char-invalid-id>`.
9. Client-forged timestamp: creating a dataset with `createdAt` != `request.time`.
10. Immutable field mutation: updating `createdAt` or `ownerId` on an existing reminder.
11. Orphaned subcollection write: creating `/users/userA/reminders/rem1` when parent `/users/userA` does not exist.
12. Unscoped list query: listing `/users/userA/reminders` without `resource.data.ownerId == request.auth.uid`.
