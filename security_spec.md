# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Strict Admin Registry**: Admin status is strictly determined by `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`. Client writes (`create`, `update`, `delete`) to `/admins/{userId}` are forbidden (`if false`).
2. **Exact Ticket Schema (`tickets/{id}`)**: Only `ownerId`, `ownerName` (1–60), `title` (3–100), `description` (1–2000), `category` (`technical|account|academic|other`), `priority` (`low|medium|high`), `status` (`open|in_progress|resolved|closed`), `createdAt`, `updatedAt` are permitted.
3. **Owner Isolation & Open-Only Edits/Deletes**:
   - Normal users can read/list only tickets where `resource.data.ownerId == request.auth.uid`.
   - On `create`, `ownerId == request.auth.uid`, `status == 'open'`, and `createdAt == request.time && updatedAt == request.time`.
   - Owners can edit (`title`, `description`, `category`, `priority`, `updatedAt`) or delete their own ticket ONLY while `status == 'open'`.
4. **Admin Status-Only Updates**:
   - Admins can update ONLY `status` and `updatedAt` (`affectedKeys().hasOnly(['status', 'updatedAt'])`).
5. **Ticket Messages (`tickets/{id}/messages/{id}`)**:
   - Only `authorId`, `text` (1–1000), `createdAt` are permitted.
   - Parent ticket must exist (`exists(...)`), and only the parent ticket's `ownerId` or an `admin` may read or create messages.

## 2. Adversarial Payloads Covered ("Dirty Dozen")
1. Extra/ghost field on ticket create (e.g. `isAdmin: true`) -> `PERMISSION_DENIED`
2. Spoofed `ownerId` on ticket create -> `PERMISSION_DENIED`
3. Non-open `status` on ticket create (e.g. `status: 'resolved'`) -> `PERMISSION_DENIED`
4. Owner editing ticket when `status != 'open'` -> `PERMISSION_DENIED`
5. Owner deleting ticket when `status != 'open'` -> `PERMISSION_DENIED`
6. Admin changing `title` or `priority` instead of only `status` & `updatedAt` -> `PERMISSION_DENIED`
7. Client attempting to write to `/admins/{uid}` -> `PERMISSION_DENIED`
8. Invalid `title` (<3 or >100 chars) or `description` (>2000 chars) or `ownerName` (>60 chars) -> `PERMISSION_DENIED`
9. Invalid `category` or `priority` enum -> `PERMISSION_DENIED`
10. Invalid document ID (`../bad` or >128 chars) -> `PERMISSION_DENIED`
11. Cross-user ticket or message read -> `PERMISSION_DENIED`
12. Message >1000 chars, spoofed `authorId`, or extra fields -> `PERMISSION_DENIED`
