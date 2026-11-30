import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  BatteryCharging,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  FilterX,
  Inbox,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { auth, clearLocalFirestoreCache } from './firebase';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HelpGuideView } from './components/HelpGuideView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { SwipeableTicketRow } from './components/SwipeableTicketRow';
import { TicketComposerSheet } from './components/TicketComposerSheet';
import { TicketDetailPane } from './components/TicketDetailPane';
import { UpgradeGuestModal } from './components/UpgradeGuestModal';
import {
  adminUpdateTicketStatus,
  checkIsAdmin,
  clearTrackedPendingWrites,
  createTicket,
  deleteTicket,
  formatAuthError,
  setBackgroundWriteErrorHandler,
  subscribeAllTickets,
  subscribeMyTickets,
  subscribePendingWriteCount,
  TICKETS_PAGE_SIZE,
  updateTicketDetails,
} from './services/ticketService';
import { getTicketSlaState } from './data/quickFixes';
import {
  CATEGORY_LABELS,
  formatTicketRef,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from './types/helpdesk';
import { exportTicketsToCSV } from './utils/dateFormat';

type WorkspaceTab = 'my_tickets' | 'admin_queue' | 'guide';

function HelpDeskWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [, setProfileTick] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('my_tickets');
  const [myTickets, setMyTickets] = useState<Ticket[]>([]);
  const [allTickets, setAllTickets] = useState<Ticket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [listenerError, setListenerError] = useState<string | null>(null);

  // Pagination cursors (25 tickets per page)
  const [myCursorStack, setMyCursorStack] = useState<(QueryDocumentSnapshot | null)[]>([null]);
  const [myHasMore, setMyHasMore] = useState(false);
  const [myLastDoc, setMyLastDoc] = useState<QueryDocumentSnapshot | null>(null);

  const [adminCursorStack, setAdminCursorStack] = useState<(QueryDocumentSnapshot | null)[]>([null]);
  const [adminHasMore, setAdminHasMore] = useState(false);
  const [adminLastDoc, setAdminLastDoc] = useState<QueryDocumentSnapshot | null>(null);

  const [pendingWriteOps, setPendingWriteOps] = useState(0);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [listenerRetryTick, setListenerRetryTick] = useState(0);

  const activeUnsubsRef = useRef<Array<() => void>>([]);
  const signingOutRef = useRef(false);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

  // Filters, category, sort & search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TicketCategory>('all');
  const [sortOrder, setSortOrder] = useState<'updated' | 'priority' | 'oldest'>('updated');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Preferences: Dark Mode & Battery Eco Mode
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem('kanso_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [ecoMode, setEcoMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('kanso_eco') === '1';
  });

  const [toast, setToast] = useState<string | null>(null);
  const [pendingSwipeDelete, setPendingSwipeDelete] = useState<Ticket | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('kanso_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('eco-mode', ecoMode);
    localStorage.setItem('kanso_eco', ecoMode ? '1' : '0');
  }, [ecoMode]);

  // Track background write queue & deferred sync errors
  useEffect(() => {
    const unsubPending = subscribePendingWriteCount(setPendingWriteOps);
    setBackgroundWriteErrorHandler((msg) => setToast(msg));
    return () => {
      unsubPending();
      setBackgroundWriteErrorHandler(null);
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthError(null);
        const adminStatus = await checkIsAdmin(nextUser);
        setIsAdmin(adminStatus);
      } else {
        setIsAdmin(false);
        setMyTickets([]);
        setAllTickets([]);
        setMyCursorStack([null]);
        setMyHasMore(false);
        setMyLastDoc(null);
        setAdminCursorStack([null]);
        setAdminHasMore(false);
        setAdminLastDoc(null);
        setSelectedTicketId(null);
        setActiveTab('my_tickets');
      }
    });
    return () => unsub();
  }, []);

  const currentMyCursor = myCursorStack[myCursorStack.length - 1] ?? null;
  const currentAdminCursor = adminCursorStack[adminCursorStack.length - 1] ?? null;

  const detachTicketListeners = () => {
    for (const unsub of activeUnsubsRef.current) {
      try {
        unsub();
      } catch {
        // Ignore already detached listeners
      }
    }
    activeUnsubsRef.current = [];
  };

  // Firestore real-time paginated subscriptions (25 tickets per page)
  useEffect(() => {
    if (!authReady || !user || signingOutRef.current) {
      detachTicketListeners();
      return;
    }

    setLoadingTickets(true);
    setListenerError(null);

    const unsubMine = subscribeMyTickets(
      user.uid,
      currentMyCursor,
      (res) => {
        setMyTickets(res.tickets);
        setMyHasMore(res.hasMore);
        setMyLastDoc(res.lastDoc);
        setLoadingTickets(false);
      },
      (err) => {
        setListenerError(err.message);
        setLoadingTickets(false);
      }
    );

    const unsubs: Array<() => void> = [unsubMine];

    if (isAdmin) {
      const unsubAll = subscribeAllTickets(
        currentAdminCursor,
        (res) => {
          setAllTickets(res.tickets);
          setAdminHasMore(res.hasMore);
          setAdminLastDoc(res.lastDoc);
        },
        (err) => console.error('Admin queue listener error:', err)
      );
      unsubs.push(unsubAll);
    } else {
      setAllTickets([]);
      setAdminHasMore(false);
      setAdminLastDoc(null);
    }

    activeUnsubsRef.current = unsubs;

    return () => {
      detachTicketListeners();
    };
  }, [authReady, user?.uid, isAdmin, currentMyCursor, currentAdminCursor, listenerRetryTick]);

  const isAdminQueueTab = activeTab === 'admin_queue' && isAdmin;
  const activeDataset = isAdminQueueTab ? allTickets : myTickets;
  const currentPageIndex = isAdminQueueTab ? adminCursorStack.length - 1 : myCursorStack.length - 1;
  const currentHasMore = isAdminQueueTab ? adminHasMore : myHasMore;

  const handleNextPage = () => {
    if (isAdminQueueTab) {
      if (!adminHasMore || !adminLastDoc) return;
      setSelectedTicketId(null);
      setAdminCursorStack((prev) => [...prev, adminLastDoc]);
    } else {
      if (!myHasMore || !myLastDoc) return;
      setSelectedTicketId(null);
      setMyCursorStack((prev) => [...prev, myLastDoc]);
    }
  };

  const handlePrevPage = () => {
    if (isAdminQueueTab) {
      if (adminCursorStack.length <= 1) return;
      setSelectedTicketId(null);
      setAdminCursorStack((prev) => prev.slice(0, -1));
    } else {
      if (myCursorStack.length <= 1) return;
      setSelectedTicketId(null);
      setMyCursorStack((prev) => prev.slice(0, -1));
    }
  };

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeDataset.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        formatTicketRef(t.id).toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.ownerName.toLowerCase().includes(q)
      );
    });

    if (sortOrder === 'priority') {
      const rank: Record<TicketPriority, number> = { high: 0, medium: 1, low: 2 };
      return [...list].sort((a, b) => {
        const diff = rank[a.priority] - rank[b.priority];
        if (diff !== 0) return diff;
        return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
      });
    }

    if (sortOrder === 'oldest') {
      return [...list].sort(
        (a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)
      );
    }

    return list;
  }, [activeDataset, statusFilter, priorityFilter, categoryFilter, sortOrder, searchQuery]);

  const selectedTicket = useMemo(
    () => activeDataset.find((t) => t.id === selectedTicketId) || null,
    [activeDataset, selectedTicketId]
  );

  const waitingToSyncCount = useMemo(
    () => activeDataset.filter((t) => t.hasPendingWrites).length,
    [activeDataset]
  );

  const totalUnsyncedCount = useMemo(() => {
    const docIds = new Set<string>();
    for (const t of myTickets) {
      if (t.hasPendingWrites) docIds.add(t.id);
    }
    for (const t of allTickets) {
      if (t.hasPendingWrites) docIds.add(t.id);
    }
    return Math.max(docIds.size, pendingWriteOps);
  }, [myTickets, allTickets, pendingWriteOps]);

  const statusCounts = useMemo(() => {
    const counts = { all: activeDataset.length, open: 0, in_progress: 0, resolved: 0, closed: 0 };
    for (const t of activeDataset) {
      counts[t.status] += 1;
    }
    return counts;
  }, [activeDataset]);

  const adminQueueStats = useMemo(() => {
    let highActive = 0;
    let overdue = 0;
    for (const t of allTickets) {
      const active = t.status === 'open' || t.status === 'in_progress';
      if (active && t.priority === 'high') highActive += 1;
      if (getTicketSlaState(t).isOverdue) overdue += 1;
    }
    return { highActive, overdue };
  }, [allTickets]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      const hasOpenDialog =
        confirmLogoutOpen ||
        upgradeModalOpen ||
        composerOpen ||
        Boolean(pendingSwipeDelete) ||
        Boolean(document.querySelector('[role="dialog"]'));

      if (e.key === 'Escape') {
        if (confirmLogoutOpen) {
          setConfirmLogoutOpen(false);
        } else if (upgradeModalOpen) {
          setUpgradeModalOpen(false);
        } else if (composerOpen) {
          setComposerOpen(false);
          setEditingTicket(null);
        } else if (pendingSwipeDelete) {
          setPendingSwipeDelete(null);
        } else if (selectedTicketId) {
          setSelectedTicketId(null);
        }
        return;
      }

      if (isTyping || hasOpenDialog) return;

      if (e.key === '/' && (activeTab === 'my_tickets' || activeTab === 'admin_queue')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditingTicket(null);
        setComposerOpen(true);
      } else if (
        e.key.toLowerCase() === 'e' &&
        selectedTicket &&
        !isAdminQueueTab &&
        selectedTicket.ownerId === user.uid &&
        selectedTicket.status === 'open'
      ) {
        e.preventDefault();
        setEditingTicket(selectedTicket);
        setComposerOpen(true);
      } else if (
        (e.key.toLowerCase() === 'j' ||
          e.key.toLowerCase() === 'k' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowUp') &&
        filteredTickets.length > 0 &&
        (activeTab === 'my_tickets' || activeTab === 'admin_queue')
      ) {
        e.preventDefault();
        const isNext = e.key.toLowerCase() === 'j' || e.key === 'ArrowDown';
        const currentIdx = filteredTickets.findIndex((t) => t.id === selectedTicketId);
        const nextIdx = isNext
          ? Math.min(filteredTickets.length - 1, currentIdx + 1)
          : Math.max(0, currentIdx <= 0 ? 0 : currentIdx - 1);
        setSelectedTicketId(filteredTickets[nextIdx].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    user,
    confirmLogoutOpen,
    composerOpen,
    upgradeModalOpen,
    pendingSwipeDelete,
    selectedTicketId,
    selectedTicket,
    isAdminQueueTab,
    filteredTickets,
    activeTab,
  ]);

  // Auth Handlers (Google Popup + Email/Password + Password Reset + Anonymous Guest + linkWithPopup/linkWithCredential)
  const handleGoogleSignIn = async () => {
    try {
      setAuthError(null);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    try {
      setAuthError(null);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const handleEmailSignUp = async (name: string, email: string, password: string) => {
    try {
      setAuthError(null);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      await cred.user.reload();
      setUser(auth.currentUser);
      setProfileTick((t) => t + 1);
      void sendEmailVerification(cred.user).catch(() => undefined);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const handlePasswordReset = async (email: string) => {
    try {
      setAuthError(null);
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      const formatted = formatAuthError(err);
      setAuthError(formatted);
      throw new Error(formatted);
    }
  };

  const handleGuestSignIn = async () => {
    try {
      setAuthError(null);
      await signInAnonymously(auth);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const handleUpgradeWithGoogle = async () => {
    if (!user) return;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await linkWithPopup(user, provider);
      await result.user.reload();
      setUser(auth.currentUser);
      setProfileTick((t) => t + 1);
      notify('Google account linked! All your existing tickets are preserved.');
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const handleUpgradeWithEmail = async (name: string, email: string, password: string) => {
    if (!user) return;
    try {
      const credential = EmailAuthProvider.credential(email, password);
      const result = await linkWithCredential(user, credential);
      await updateProfile(result.user, { displayName: name });
      await result.user.reload();
      void sendEmailVerification(result.user).catch(() => undefined);
      setUser(auth.currentUser);
      setProfileTick((t) => t + 1);
      notify('Account saved! All your existing tickets are preserved.');
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      notify(`Verification link sent to ${user.email}.`);
    } catch (err) {
      notify(formatAuthError(err));
    }
  };

  const executeSignOut = async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    setConfirmLogoutOpen(false);

    try {
      // 1. Unsubscribe all Firestore listeners cleanly before terminating/clearing cache
      detachTicketListeners();
      setSelectedTicketId(null);

      // 2. Sign out of Firebase Auth
      await signOut(auth);

      // 3. Allow child detail pane unmount effects to finish detaching message listeners
      await new Promise((resolve) => setTimeout(resolve, 40));

      // 4. Clear tracked pending write counters and wipe the local IndexedDB Firestore cache
      clearTrackedPendingWrites();
      await clearLocalFirestoreCache();
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  };

  const handleRequestSignOut = () => {
    if (user?.isAnonymous || totalUnsyncedCount > 0) {
      setConfirmLogoutOpen(true);
      return;
    }
    void executeSignOut();
  };

  // Ticket CRUD Handlers
  const handleSaveTicket = async (data: {
    title: string;
    description: string;
    category: Ticket['category'];
    priority: Ticket['priority'];
  }) => {
    if (!user) return;
    if (editingTicket) {
      const syncState = await updateTicketDetails(editingTicket.id, data);
      notify(
        syncState === 'queued'
          ? `Updated ${formatTicketRef(editingTicket.id)} offline (waiting to sync).`
          : `Updated ${formatTicketRef(editingTicket.id)}.`
      );
      setEditingTicket(null);
    } else {
      const result = await createTicket(user, data);
      if (myCursorStack.length > 1) {
        setMyCursorStack([null]);
      }
      setSelectedTicketId(result.id);
      if (activeTab !== 'my_tickets' && activeTab !== 'admin_queue') {
        setActiveTab('my_tickets');
      }
      notify(
        result.syncState === 'queued'
          ? `Saved ${formatTicketRef(result.id)} offline (waiting to sync).`
          : `Ticket ${formatTicketRef(result.id)} submitted.`
      );
    }
  };

  const handleDeleteTicket = async (ticket: Ticket) => {
    try {
      const syncState = await deleteTicket(ticket.id);
      if (selectedTicketId === ticket.id) setSelectedTicketId(null);
      setPendingSwipeDelete(null);
      notify(
        syncState === 'queued'
          ? `Deleted ${formatTicketRef(ticket.id)} offline (waiting to sync).`
          : `Deleted ${formatTicketRef(ticket.id)}.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete ticket.');
    }
  };

  const handleAdminSaveStatus = async (ticket: Ticket, status: TicketStatus) => {
    try {
      const syncState = await adminUpdateTicketStatus(ticket.id, status);
      notify(
        syncState === 'queued'
          ? `Marked ${formatTicketRef(ticket.id)} as ${STATUS_LABELS[status]} (waiting to sync).`
          : `${formatTicketRef(ticket.id)} updated to ${STATUS_LABELS[status]}.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update ticket status.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090D16]">
        <div className="text-sm text-slate-500 dark:text-slate-400">Loading workspace...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col">
        <OfflineIndicator pendingCount={totalUnsyncedCount} />
        <div className="flex-1">
          <AuthGate
            onGoogleSignIn={handleGoogleSignIn}
            onEmailSignIn={handleEmailSignIn}
            onEmailSignUp={handleEmailSignUp}
            onPasswordReset={handlePasswordReset}
            onGuestSignIn={handleGuestSignIn}
            authError={authError}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      <OfflineIndicator pendingCount={totalUnsyncedCount} />

      {/* Desktop 3-Zone Top Bar Contract (md+) */}
      <header className="hidden md:flex items-center justify-between gap-8 px-6 h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('my_tickets')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kanso Desk
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => {
              setActiveTab('my_tickets');
              setSelectedTicketId(null);
            }}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'my_tickets'
                ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            My Tickets
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('admin_queue');
                setSelectedTicketId(null);
              }}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'admin_queue'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Admin Queue
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'guide'
                ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Account & Guide
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingTicket(null);
              setComposerOpen(true);
            }}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Ticket</span>
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleRequestSignOut}
            aria-label="Sign Out"
            title={
              totalUnsyncedCount > 0
                ? `Sign Out (${totalUnsyncedCount} unsynced changes)`
                : 'Sign Out'
            }
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Compact Top App Bar */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-3 sm:px-4 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-md shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
          Kanso Desk
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => {
              setEditingTicket(null);
              setComposerOpen(true);
            }}
            aria-label="New Ticket"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New</span>
          </button>
        </div>
      </header>

      {/* Guest Mode Save Account Prompt Bar */}
      {user.isAnonymous && (
        <div className="border-b border-blue-200 dark:border-blue-900/60 bg-blue-50/80 dark:bg-blue-950/35 px-3 sm:px-6 py-2.5 shrink-0">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-700 dark:text-slate-200">
              You are browsing in <strong>Guest Mode</strong>. Save your account to keep your tickets across sessions.
            </span>
            <button
              type="button"
              onClick={() => setUpgradeModalOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Save my account</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-h-0 pb-16 md:pb-0">
        {activeTab === 'guide' ? (
          <div className="flex-1 overflow-y-auto">
            <HelpGuideView
              user={user}
              isAdmin={isAdmin}
              darkMode={darkMode}
              ecoMode={ecoMode}
              unsyncedCount={totalUnsyncedCount}
              signingOut={signingOut}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onToggleEcoMode={() => setEcoMode((e) => !e)}
              onOpenSaveAccount={() => setUpgradeModalOpen(true)}
              onResendVerification={handleResendVerification}
              onSignOut={handleRequestSignOut}
              onNotify={notify}
            />
          </div>
        ) : (
          <>
            {/* Workspace Toolbar */}
            <div className="border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0F1623]/70 px-3 sm:px-6 py-3 shrink-0">
              <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto no-scrollbar">
                  <span className="px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    This page:
                  </span>
                  {(
                    [
                      ['all', 'All'],
                      ['open', 'Open'],
                      ['in_progress', 'In Progress'],
                      ['resolved', 'Resolved'],
                      ['closed', 'Closed'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                        statusFilter === key
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {label} ({statusCounts[key]})
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {waitingToSyncCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 px-2">
                      <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                      <span className="tabular-nums">{waitingToSyncCount} waiting to sync</span>
                    </span>
                  )}

                  <div className="relative flex-1 min-w-[160px] sm:flex-initial sm:w-60">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search this page (/)"
                      aria-label="Search tickets on this page"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <select
                    aria-label="Filter by priority"
                    value={priorityFilter}
                    onChange={(e) =>
                      setPriorityFilter(e.target.value as 'all' | TicketPriority)
                    }
                    className="min-h-[44px] min-w-[112px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">All Priorities</option>
                    {(['high', 'medium', 'low'] as TicketPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(e.target.value as 'all' | TicketCategory)
                    }
                    className="min-h-[44px] min-w-[118px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">All Categories</option>
                    {(Object.keys(CATEGORY_LABELS) as TicketCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sort tickets"
                    value={sortOrder}
                    onChange={(e) =>
                      setSortOrder(e.target.value as 'updated' | 'priority' | 'oldest')
                    }
                    className="min-h-[44px] min-w-[122px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="updated">Newest updated</option>
                    <option value="priority">Highest priority</option>
                    <option value="oldest">Oldest first</option>
                  </select>

                  {(searchQuery.trim() !== '' ||
                    statusFilter !== 'all' ||
                    priorityFilter !== 'all' ||
                    categoryFilter !== 'all' ||
                    sortOrder !== 'updated') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                        setPriorityFilter('all');
                        setCategoryFilter('all');
                        setSortOrder('updated');
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      exportTicketsToCSV(
                        filteredTickets,
                        isAdminQueueTab ? 'kanso-admin-queue' : 'kanso-my-tickets'
                      )
                    }
                    disabled={filteredTickets.length === 0}
                    title="Export visible tickets to CSV"
                    className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEcoMode((e) => !e)}
                    aria-label={ecoMode ? 'Disable Battery Saver' : 'Enable Battery Saver'}
                    title={ecoMode ? 'Battery Saver: On' : 'Battery Saver: Off'}
                    className={`hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      ecoMode
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <BatteryCharging className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                    className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>

                  <div className="hidden md:block">
                    <PWAInstallButton compact />
                  </div>
                </div>
              </div>
            </div>

            {isAdminQueueTab && (
              <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0B101B] px-3 sm:px-6 py-2 shrink-0">
                <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      This page:
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Open: <strong className="text-slate-900 dark:text-white">{statusCounts.open}</strong>
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      In Progress: <strong className="text-slate-900 dark:text-white">{statusCounts.in_progress}</strong>
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      High Priority Active:{' '}
                      <strong className={adminQueueStats.highActive > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'}>
                        {adminQueueStats.highActive}
                      </strong>
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Past Response Target:{' '}
                      <strong className={adminQueueStats.overdue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}>
                        {adminQueueStats.overdue}
                      </strong>
                    </span>
                  </div>
                  {adminQueueStats.highActive > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('all');
                        setPriorityFilter('high');
                        setSortOrder('oldest');
                      }}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Focus High Priority
                    </button>
                  )}
                </div>
              </div>
            )}

            {listenerError && (
              <div
                role="alert"
                className="px-4 sm:px-6 py-3 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300"
              >
                <span>Unable to sync tickets: {listenerError}</span>
                <button
                  type="button"
                  onClick={() => setListenerRetryTick((n) => n + 1)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-rose-950 text-rose-700 dark:text-rose-200 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Master-Detail Split Workspace */}
            <div className="flex-1 flex min-h-0 max-w-[1440px] w-full mx-auto lg:border-x lg:border-slate-200 lg:dark:border-slate-800">
              <div
                className={`w-full lg:w-[440px] xl:w-[480px] shrink-0 lg:border-r lg:border-slate-200 lg:dark:border-slate-800 overflow-y-auto bg-white dark:bg-[#0F1623] ${
                  selectedTicket ? 'hidden lg:block' : 'block'
                }`}
              >
                {loadingTickets ? (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {[1, 2, 3, 4].map((row) => (
                      <div key={row} className="px-5 py-4 space-y-2">
                        <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                        <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                      </div>
                    ))}
                  </div>
                ) : filteredTickets.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-4">
                    <div className="h-11 w-11 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 mx-auto flex items-center justify-center">
                      {activeDataset.length === 0 ? (
                        <Inbox className="h-5 w-5" />
                      ) : (
                        <FilterX className="h-5 w-5" />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {activeDataset.length === 0
                          ? isAdminQueueTab
                            ? 'No support tickets in queue'
                            : 'No tickets submitted yet'
                          : 'No tickets match your filters'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                        {activeDataset.length === 0
                          ? 'Create your first support request. Everything works offline and syncs automatically.'
                          : `Showing 0 of ${activeDataset.length} ticket${activeDataset.length === 1 ? '' : 's'} on this page.`}
                      </p>
                      {activeDataset.length > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                          {[
                            searchQuery.trim() ? `Search: "${searchQuery.trim()}"` : null,
                            statusFilter !== 'all' ? `Status: ${STATUS_LABELS[statusFilter]}` : null,
                            priorityFilter !== 'all' ? `Priority: ${PRIORITY_LABELS[priorityFilter]}` : null,
                            categoryFilter !== 'all' ? `Category: ${CATEGORY_LABELS[categoryFilter]}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>

                    {activeDataset.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTicket(null);
                          setComposerOpen(true);
                        }}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Create First Ticket</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                          setPriorityFilter('all');
                          setCategoryFilter('all');
                          setSortOrder('updated');
                        }}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Clear all filters</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div>
                    {filteredTickets.map((ticket) => (
                      <SwipeableTicketRow
                        key={ticket.id}
                        ticket={ticket}
                        isSelected={ticket.id === selectedTicketId}
                        isAdminView={isAdminQueueTab}
                        ecoMode={ecoMode}
                        onSelect={(t) => setSelectedTicketId(t.id)}
                        onQuickAdvance={(t, next) => void handleAdminSaveStatus(t, next)}
                        onQuickEdit={(t) => {
                          setEditingTicket(t);
                          setComposerOpen(true);
                        }}
                        onQuickDelete={(t) => setPendingSwipeDelete(t)}
                      />
                    ))}

                    {(currentPageIndex > 0 || currentHasMore) && (
                      <div className="px-3.5 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs bg-slate-50/70 dark:bg-slate-900/40">
                        <button
                          type="button"
                          onClick={handlePrevPage}
                          disabled={currentPageIndex === 0}
                          className="min-h-[44px] inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          <span>Previous</span>
                        </button>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Page {currentPageIndex + 1} · {TICKETS_PAGE_SIZE}/page
                        </span>
                        <button
                          type="button"
                          onClick={handleNextPage}
                          disabled={!currentHasMore}
                          className="min-h-[44px] inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                className={`flex-1 min-w-0 min-h-0 flex flex-col ${
                  selectedTicket ? 'block' : 'hidden lg:flex'
                }`}
              >
                <TicketDetailPane
                  ticket={selectedTicket}
                  currentUser={user}
                  isAdmin={isAdmin}
                  isAdminMode={isAdminQueueTab}
                  onClosePane={() => setSelectedTicketId(null)}
                  onEditTicket={(t) => {
                    setEditingTicket(t);
                    setComposerOpen(true);
                  }}
                  onDeleteTicket={handleDeleteTicket}
                  onAdminSaveStatus={handleAdminSaveStatus}
                  onNotify={notify}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mobile Bottom Thumb-Zone Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-safe bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-3 h-full items-center">
          <button
            type="button"
            onClick={() => {
              setActiveTab('my_tickets');
              setSelectedTicketId(null);
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'my_tickets'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Inbox className="h-5 w-5" />
            <span className="text-[10px] font-medium">Tickets</span>
          </button>

          {isAdmin ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('admin_queue');
                setSelectedTicketId(null);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTab === 'admin_queue'
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Shield className="h-5 w-5" />
              <span className="text-[10px] font-medium">Admin</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingTicket(null);
                setComposerOpen(true);
              }}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              <Plus className="h-5 w-5" />
              <span className="text-[10px] font-medium">New</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'guide'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span className="text-[10px] font-medium">Account</span>
          </button>
        </div>
      </nav>

      {/* Ticket Create / Edit Modal / Bottom Sheet */}
      <TicketComposerSheet
        isOpen={composerOpen}
        editingTicket={editingTicket}
        existingTickets={myTickets}
        ecoMode={ecoMode}
        onClose={() => {
          setComposerOpen(false);
          setEditingTicket(null);
        }}
        onSolvedSelfHelp={() => notify('Glad that fixed it!')}
        onSubmit={handleSaveTicket}
      />

      {/* Guest Save Account Upgrade Modal */}
      <UpgradeGuestModal
        isOpen={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        onLinkEmail={handleUpgradeWithEmail}
        onLinkGoogle={handleUpgradeWithGoogle}
      />

      {/* Delete Confirmation Modal */}
      {pendingSwipeDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-ticket-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingSwipeDelete(null);
          }}
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="delete-ticket-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Delete {formatTicketRef(pendingSwipeDelete.id)}?
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  Are you sure you want to permanently delete{' '}
                  <strong>{pendingSwipeDelete.title}</strong>? Only Open tickets can be deleted, and this action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingSwipeDelete(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteTicket(pendingSwipeDelete)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guest / Unsynced Changes Logout Warning Modal */}
      {confirmLogoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsynced-logout-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmLogoutOpen(false);
          }}
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="unsynced-logout-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  {user.isAnonymous ? 'Guest tickets will be lost' : 'Unsynced offline changes'}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {user.isAnonymous ? (
                    <>
                      You are signed in as a guest. Signing out ends this guest session, and your guest tickets will be lost. Save your account first if you want to keep them.
                      {totalUnsyncedCount > 0 && (
                        <>
                          {' '}
                          You also have <strong>{totalUnsyncedCount}</strong> pending change
                          {totalUnsyncedCount === 1 ? '' : 's'} waiting to sync with Firestore.
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      You have <strong>{totalUnsyncedCount}</strong> pending change
                      {totalUnsyncedCount === 1 ? '' : 's'} waiting to sync with Firestore. Signing out now clears your local offline cache and will discard unsent changes.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Stay Signed In
              </button>
              {user.isAnonymous && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmLogoutOpen(false);
                    setUpgradeModalOpen(true);
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Save my account</span>
                </button>
              )}
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void executeSignOut()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {signingOut
                  ? 'Signing out...'
                  : totalUnsyncedCount > 0
                    ? 'Sign Out & Clear Cache'
                    : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-4 z-50 flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 dark:bg-slate-800 pl-4 pr-2 py-1 text-xs font-medium text-white shadow-lg max-w-[calc(100vw-2rem)]"
        >
          <span className="py-2">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HelpDeskWorkspace />
    </ErrorBoundary>
  );
}
