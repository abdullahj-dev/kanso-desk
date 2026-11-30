import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  type QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  FIELD_LIMITS,
  type Ticket,
  type TicketCategory,
  type TicketMessage,
  type TicketPriority,
  type TicketStatus,
} from '../types/helpdesk';

export const TICKETS_PAGE_SIZE = 25;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
        return 'Permission denied by Firestore security rules.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

export type SyncState = 'synced' | 'queued';

let pendingWriteOps = 0;
const pendingCountSubscribers = new Set<(count: number) => void>();
let backgroundWriteErrorHandler: ((message: string) => void) | null = null;

function notifyPendingSubscribers(): void {
  for (const cb of pendingCountSubscribers) {
    cb(pendingWriteOps);
  }
}

export function subscribePendingWriteCount(cb: (count: number) => void): () => void {
  pendingCountSubscribers.add(cb);
  cb(pendingWriteOps);
  return () => {
    pendingCountSubscribers.delete(cb);
  };
}

export function clearTrackedPendingWrites(): void {
  pendingWriteOps = 0;
  notifyPendingSubscribers();
}

export function setBackgroundWriteErrorHandler(handler: ((message: string) => void) | null): void {
  backgroundWriteErrorHandler = handler;
}

async function runNonBlockingWrite(
  writePromise: Promise<void>,
  operationType: OperationType,
  path: string
): Promise<SyncState> {
  pendingWriteOps += 1;
  notifyPendingSubscribers();

  let settledBeforeReturn = false;

  const tracked = writePromise
    .then(() => {
      pendingWriteOps = Math.max(0, pendingWriteOps - 1);
      notifyPendingSubscribers();
      return 'synced' as const;
    })
    .catch((err) => {
      pendingWriteOps = Math.max(0, pendingWriteOps - 1);
      notifyPendingSubscribers();
      try {
        handleFirestoreError(err, operationType, path);
      } catch (structuredErr) {
        if (settledBeforeReturn) {
          backgroundWriteErrorHandler?.(extractErrorMessage(structuredErr));
          return 'queued' as const;
        }
        throw structuredErr;
      }
    });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    settledBeforeReturn = true;
    return 'queued';
  }

  const timeoutPromise = new Promise<'queued'>((resolve) => {
    setTimeout(() => resolve('queued'), 350);
  });

  const result = await Promise.race([tracked, timeoutPromise]);
  if (result === 'queued') {
    settledBeforeReturn = true;
  }
  return result;
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  return null;
}

function mapTicketDoc(docSnap: QueryDocumentSnapshot): Ticket {
  const data = docSnap.data({ serverTimestamps: 'estimate' });
  return {
    id: docSnap.id,
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? 'User'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as TicketCategory) || 'other',
    priority: (data.priority as TicketPriority) || 'medium',
    status: (data.status as TicketStatus) || 'open',
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
    hasPendingWrites: docSnap.metadata.hasPendingWrites,
  };
}

export interface PaginatedTicketsResult {
  tickets: Ticket[];
  hasMore: boolean;
  lastDoc: QueryDocumentSnapshot | null;
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'permission-denied' || code === 'unavailable') {
      return false;
    }
    console.warn(`Admin role check skipped for ${path}:`, err);
    return false;
  }
}

export function subscribeMyTickets(
  uid: string,
  cursor: QueryDocumentSnapshot | null,
  onData: (result: PaginatedTicketsResult) => void,
  onError: (err: Error) => void
): () => void {
  const primaryQuery = cursor
    ? query(
        collection(db, 'tickets'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(TICKETS_PAGE_SIZE + 1)
      )
    : query(
        collection(db, 'tickets'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(TICKETS_PAGE_SIZE + 1)
      );

  let activeUnsub: (() => void) | null = null;
  let cancelled = false;

  const subscribeFallback = () => {
    const fallbackQuery = query(
      collection(db, 'tickets'),
      where('ownerId', '==', uid),
      limit(TICKETS_PAGE_SIZE + 1)
    );
    activeUnsub = onSnapshot(
      fallbackQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const docs = snapshot.docs;
        const hasMore = docs.length > TICKETS_PAGE_SIZE;
        const pageDocs = hasMore ? docs.slice(0, TICKETS_PAGE_SIZE) : docs;
        const tickets = pageDocs
          .map(mapTicketDoc)
          .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
        onData({
          tickets,
          hasMore,
          lastDoc: pageDocs[pageDocs.length - 1] ?? null,
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'tickets');
        } catch (structuredErr) {
          onError(new Error(extractErrorMessage(structuredErr)));
        }
      }
    );
  };

  activeUnsub = onSnapshot(
    primaryQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      const docs = snapshot.docs;
      const hasMore = docs.length > TICKETS_PAGE_SIZE;
      const pageDocs = hasMore ? docs.slice(0, TICKETS_PAGE_SIZE) : docs;
      onData({
        tickets: pageDocs.map(mapTicketDoc),
        hasMore,
        lastDoc: pageDocs[pageDocs.length - 1] ?? null,
      });
    },
    (err) => {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'failed-precondition' && !cancelled) {
        console.warn('Firestore index missing for ownerId+updatedAt; using client-sorted fallback:', err.message);
        subscribeFallback();
        return;
      }
      try {
        handleFirestoreError(err, OperationType.LIST, 'tickets');
      } catch (structuredErr) {
        onError(new Error(extractErrorMessage(structuredErr)));
      }
    }
  );

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export function subscribeAllTickets(
  cursor: QueryDocumentSnapshot | null,
  onData: (result: PaginatedTicketsResult) => void,
  onError: (err: Error) => void
): () => void {
  const adminQuery = cursor
    ? query(
        collection(db, 'tickets'),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(TICKETS_PAGE_SIZE + 1)
      )
    : query(
        collection(db, 'tickets'),
        orderBy('updatedAt', 'desc'),
        limit(TICKETS_PAGE_SIZE + 1)
      );

  return onSnapshot(
    adminQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      const docs = snapshot.docs;
      const hasMore = docs.length > TICKETS_PAGE_SIZE;
      const pageDocs = hasMore ? docs.slice(0, TICKETS_PAGE_SIZE) : docs;
      onData({
        tickets: pageDocs.map(mapTicketDoc),
        hasMore,
        lastDoc: pageDocs[pageDocs.length - 1] ?? null,
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'tickets');
      } catch (structuredErr) {
        onError(new Error(extractErrorMessage(structuredErr)));
      }
    }
  );
}

export function subscribeTicketMessages(
  ticketId: string,
  onData: (messages: TicketMessage[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `tickets/${ticketId}/messages`;
  const messagesQuery = query(
    collection(db, 'tickets', ticketId, 'messages'),
    orderBy('createdAt', 'asc'),
    limitToLast(50)
  );

  return onSnapshot(
    messagesQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items: TicketMessage[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          authorId: String(data.authorId ?? ''),
          text: String(data.text ?? ''),
          createdAt: toDateOrNull(data.createdAt),
          hasPendingWrites: docSnap.metadata.hasPendingWrites,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (structuredErr) {
        onError(new Error(extractErrorMessage(structuredErr)));
      }
    }
  );
}

export async function createTicket(
  user: User,
  input: {
    title: string;
    description: string;
    category: TicketCategory;
    priority: TicketPriority;
  }
): Promise<{ id: string; syncState: SyncState }> {
  const ref = doc(collection(db, 'tickets'));
  const rawName =
    user.displayName?.trim() ||
    (user.isAnonymous ? 'Guest' : user.email?.split('@')[0]?.trim()) ||
    'User';
  const ownerName = rawName.slice(0, FIELD_LIMITS.OWNER_NAME_MAX);

  const title = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
  const description = input.description.trim().slice(0, FIELD_LIMITS.DESCRIPTION_MAX);

  try {
    const syncState = await runNonBlockingWrite(
      setDoc(ref, {
        ownerId: user.uid,
        ownerName,
        title,
        description,
        category: input.category,
        priority: input.priority,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      `tickets/${ref.id}`
    );
    return { id: ref.id, syncState };
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export async function updateTicketDetails(
  ticketId: string,
  input: {
    title: string;
    description: string;
    category: TicketCategory;
    priority: TicketPriority;
  }
): Promise<SyncState> {
  const title = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
  const description = input.description.trim().slice(0, FIELD_LIMITS.DESCRIPTION_MAX);

  try {
    return await runNonBlockingWrite(
      updateDoc(doc(db, 'tickets', ticketId), {
        title,
        description,
        category: input.category,
        priority: input.priority,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      `tickets/${ticketId}`
    );
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export async function deleteTicket(ticketId: string): Promise<SyncState> {
  try {
    return await runNonBlockingWrite(
      deleteDoc(doc(db, 'tickets', ticketId)),
      OperationType.DELETE,
      `tickets/${ticketId}`
    );
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export async function adminUpdateTicketStatus(
  ticketId: string,
  status: TicketStatus
): Promise<SyncState> {
  try {
    return await runNonBlockingWrite(
      updateDoc(doc(db, 'tickets', ticketId), {
        status,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      `tickets/${ticketId}`
    );
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export async function addTicketMessage(
  ticketId: string,
  user: User,
  text: string
): Promise<SyncState> {
  const ref = doc(collection(db, 'tickets', ticketId, 'messages'));
  const cleanText = text.trim().slice(0, FIELD_LIMITS.MESSAGE_MAX);

  try {
    return await runNonBlockingWrite(
      setDoc(ref, {
        authorId: user.uid,
        text: cleanText,
        createdAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      `tickets/${ticketId}/messages/${ref.id}`
    );
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup request was cancelled.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Authentication settings.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}
