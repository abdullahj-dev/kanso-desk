# Kanso Desk: Student & IT Help Desk

**Student:** Abdullah Javaid  
**Roll Number:** S25BDOCS1M01146  
**Assigned Project:** Simple Help Desk (Create tickets, view own tickets, and allow admin status updates)

---

## What It Does

- **Firebase Authentication:** Sign in with Google, Email/Password (sign up, login, logout, and password reset), or start right away in **Guest Mode** and link your account later (`Save my account`) without losing any tickets.
- **Full Ticket CRUD:** Create, view, search, edit, and delete support tickets. Requesters can edit or delete their own tickets only while they remain `Open`.
- **Admin Triage Queue:** Designated admins (matched by a document at `admins/{uid}` in Firestore) view all submitted tickets, filter by status/priority/category, track response targets, and update status (`Open`, `In Progress`, `Resolved`, `Closed`).
- **Live Reply Threads:** Requesters and staff can reply back and forth inside each ticket (`tickets/{id}/messages/{id}`), with quick reply snippets and keyboard send (`Ctrl+Enter` / `Cmd+Enter`).
- **Built-in Quick Fixes:** Common Wi-Fi, portal login, LMS upload, and lab hardware checklists appear automatically while typing a ticket so simple problems can be fixed on the spot.
- **Offline Support & PWA:** Uses Firestore local cache (`persistentLocalCache`) so queued creates, edits, deletions, and replies show a **Waiting to sync** badge offline and upload automatically when internet returns. Installable as a PWA on desktop and mobile.

---

## Firebase Spark Plan Setup (Free Tier Only)

This project uses **only Firebase Authentication and Cloud Firestore** (no Cloud Storage, Cloud Functions, or paid APIs).

1. Open your project in [Firebase Console](https://console.firebase.google.com).
2. Under **Authentication -> Sign-in method**, enable:
   - **Google**
   - **Email/Password**
   - **Anonymous**
3. Make sure **Cloud Firestore** is enabled and publish `firestore.rules` (and `firestore.indexes.json` for the `ownerId` + `updatedAt` index).
4. To grant Admin access, add an empty document at `admins/{uid}` in Firestore Console (the app never writes to `admins`).
5. App configuration is stored in `firebase-applet-config.json` (`firestoreDatabaseId` supports either your provisioned database ID or `"(default)"`).

---

## Local Development & Vercel Deployment

```bash
npm install
npm run dev
```

Verify types and build:

```bash
npm run lint
npm run build
```

Deploy on Vercel using Framework Preset **Vite**, Build Command `npm run build`, and Output Directory `dist` (`vercel.json` handles client-side routing).
