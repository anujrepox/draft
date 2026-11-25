# Security Specification & Invariants

## 1. Data Invariants
1. **Project Integrity**: A published `Project` document must always carry `ownerId == request.auth.uid` on creation, immutable `ownerId` and `createdAt` after creation, valid category and license enums, non-negative bounded `priceCents`, and server-enforced `request.time` timestamps.
2. **Version Snapshot Integrity**: Every `ProjectVersion` document under `/projects/{projectId}/versions/{versionId}` must belong to an existing parent `Project` (`existsAfter` / `getAfter` Master Gate), carry `projectId == projectId`, match the parent project's `ownerId`, enforce server `request.time` on `createdAt`, be immutable once created (`allow update: if false`), and be readable/creatable/deletable only by the parent project's owner or a verified admin.
3. **Purchase Referential Integrity**: A `Purchase` record can only be created by a verified user (`buyerId == request.auth.uid`) for an existing `Project` document (`exists(/databases/$(database)/documents/projects/$(incoming().projectId))`), and cannot be modified or deleted by buyers.
4. **Inquiry PII & Status Isolation**: An `Inquiry` document contains PII (`senderEmail`, `senderName`) and can only be read or listed by its creator (`senderId == request.auth.uid`) or the verified studio admin. New inquiries must enter with `status == 'New'`, and only the verified studio admin can transition `status`.
5. **Admin Isolation**: Admin privileges are derived solely from verified studio owner email (`anujsharmatab2008@gmail.com` with `email_verified == true`) or server-provisioned `/admins/{uid}` documents that cannot be written by clients.
6. **Workspace Collaboration Master Gate & RBAC**: Access to `/workspaces/{workspaceId}/files` and `/workspaces/{workspaceId}/presence` is strictly gated on the parent workspace owner or an active `/workspaces/{workspaceId}/members/{uid}` document. Only `owner` or `editor` roles can write files or folders; `viewer` role has read-only access. Self-joining via `members/{uid}` requires the exact parent `inviteCode` (`get(...).data.inviteCode == incoming().inviteCodeProvided`), cannot assign `owner`, and honors `defaultAccess` (`approval`, `restricted`, `link_viewer`, `link_editor`).
7. **Collaboration Code Directory & Admin-Approved Join Requests**: `/collabCodes/{codeId}` forbids `list` queries (`allow list: if false`) so codes cannot be enumerated, and requires atomic creation paired with the owner's `/workspaces/{workspaceId}` (`getAfter`). Join requests under `/workspaces/{workspaceId}/requests/{uid}` require matching `codeProvided == workspace.inviteCode`, force initial `status == 'pending'` and `assignedRole == 'none'`, restrict `list` queries via `resource.data.ownerId` / `resource.data.userId` (no `get()` in `allow list`), and enforce atomic member creation (`existsAfter`/`getAfter`) when accepted by the workspace owner.
8. **Personal Saved Workspace Projects & Files**: `/users/{userId}/savedProjects/{projectId}` and `/users/{userId}/savedProjects/{projectId}/files/{fileId}` are strictly private to `userId == request.auth.uid` (verified user), enforce immutable `ownerId` / `projectId` / `createdAt`, validate `existsAfter`/`getAfter` parent ownership on file creation, and lock `allow list` queries to `userId == request.auth.uid && resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Project Create**: `{ ownerId: "victim-uid", ... }` by another user -> DENIED.
2. **Shadow Field Injection on Project**: `{ ...validProject, isFeatured: true }` -> DENIED (`hasOnly` check).
3. **Unverified Email Project Publish**: Authenticated user with `email_verified: false` attempting project create -> DENIED.
4. **Oversized Document ID Poisoning**: Creating `/projects/` or `/versions/` with 300-char invalid ID containing `$` or `/` -> DENIED (`isValidId`).
5. **Immutable Owner Overwrite**: Owner updating their project with `ownerId: "new-owner"` -> DENIED.
6. **Client Timestamp Forgery**: Creating a project, version snapshot, or inquiry with `createdAt != request.time` -> DENIED.
7. **Orphaned Purchase Creation**: Creating a purchase referencing non-existent `projectId: "ghost-999"` -> DENIED (`exists()` check).
8. **Purchase Price Tampering / Post-Create Edit**: Buyer calling `update` on `/purchases/{id}` -> DENIED.
9. **Version History Unauthorized Write / Tamper**: Non-owner user creating or updating a version snapshot under `/projects/{projectId}/versions/{versionId}` -> DENIED (Master Gate + `allow update: if false`).
10. **Version History Blanket List Scraping**: Non-owner user listing `/projects/{projectId}/versions` without `ownerId == request.auth.uid` -> DENIED (`resource.data.ownerId == request.auth.uid`).
11. **Inquiry Escalation on Update**: Sender updating their own inquiry `status` from `"New"` to `"Quoted"` -> DENIED (only `isAdmin()` can update inquiries).
12. **Admin Spoofing via Email Unverified**: Attacker with `email: "anujsharmatab2008@gmail.com"` and `email_verified: false` -> DENIED.
13. **Workspace Self-Escalation / Bad Invite Code**: User joining `/workspaces/{id}/members/{uid}` with `role: "owner"` or wrong `inviteCodeProvided`, or when `defaultAccess == "restricted"` or `"approval"` -> DENIED.
14. **Viewer File Tampering / Revoked Member Write**: A `viewer` member or removed collaborator writing to `/workspaces/{id}/files/{fileId}` or changing `inviteCode` on `/workspaces/{id}` -> DENIED.
15. **Self-Approved Join Request / Code Enumeration**: Requester creating `/workspaces/{id}/requests/{uid}` with `status: "accepted"` or wrong `codeProvided`, or attempting `list` on `/collabCodes` -> DENIED.
16. **Personal Saved Project Cross-User Access / Orphaned File**: User A reading, listing, or creating files under `/users/{userB}/savedProjects/{projectId}` or creating a file whose `ownerId != request.auth.uid` -> DENIED.


