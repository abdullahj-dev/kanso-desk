# Kanso Desk — Firebase Help Desk

**Student:** Abdullah Javaid  
**Roll Number:** S25BDOCS1M01146  
**Assigned Project:** Simple Help Desk — Create tickets, view own tickets, and allow admin status updates.

---

## Features

- **Firebase Authentication:** Email/Password sign up, login, logout, and password reset, plus **Anonymous Guest Mode** with **"Save my account"** (`linkWithCredential`) to upgrade without losing tickets.
- **Cloud Firestore CRUD:** Create, read, edit, and delete tickets. Users can edit or delete **only while a ticket is `Open`**.
- **Admin Dashboard:** Admins (identified by a document at `admins/{uid}` in Firestore) view all tickets and update ticket `status` across `Open`, `In Progress`, `Resolved`, and `Closed` (updating only `status` and `updatedAt`).
- **Reply Threads:** Real-time message threads under `tickets/{id}/messages/{id}`.
- **Offline Support:** Firestore IndexedDB persistence (`persistentLocalCache`) with **"Waiting to sync"** badges on unsent changes and an installable PWA shell (`vite-plugin-pwa`).
- **UX & Accessibility:** Search, status/priority filters, dark mode, battery eco mode, swipe actions paired with standard buttons, and loading/empty/error states.

---

## Firebase Spark Setup (Free Plan Only)

1. Create a free Spark Plan project in [Firebase Console](https://console.firebase.google.com).
2. Enable **Authentication → Sign-in method**:
   - **Email/Password**
   - **Anonymous**
3. Create a **Cloud Firestore** database and publish `firestore.rules`.
4. To grant Admin access to a user, create an empty document at `admins/{uid}` directly in the Firestore Console (the app never writes to `admins`).
5. Update `firebase-applet-config.json` with your Firebase web app config (set `"firestoreDatabaseId": "(default)"` for a standard Console database).

---

## Local Development & Vercel Deployment

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

Deploy to Vercel with Framework Preset **Vite**, Build Command `npm run build`, and Output Directory `dist` (`vercel.json` handles SPA routing).
