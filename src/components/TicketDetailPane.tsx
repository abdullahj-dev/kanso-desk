import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Edit3,
  Lock,
  PlayCircle,
  Send,
  Trash2,
} from 'lucide-react';
import {
  ADMIN_QUICK_REPLIES,
  getTicketSlaState,
  REQUESTER_QUICK_REPLIES,
} from '../data/quickFixes';
import {
  addTicketMessage,
  subscribeTicketMessages,
} from '../services/ticketService';
import {
  CATEGORY_LABELS,
  FIELD_LIMITS,
  formatTicketRef,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Ticket,
  type TicketMessage,
  type TicketStatus,
} from '../types/helpdesk';
import { formatExactTimestamp, formatRelativeTime } from '../utils/dateFormat';

interface TicketDetailPaneProps {
  ticket: Ticket | null;
  currentUser: User;
  isAdmin: boolean;
  isAdminMode: boolean;
  onClosePane: () => void;
  onEditTicket: (ticket: Ticket) => void;
  onDeleteTicket: (ticket: Ticket) => Promise<void>;
  onAdminSaveStatus: (ticket: Ticket, status: TicketStatus) => Promise<void>;
  onNotify: (message: string) => void;
}

const LIFECYCLE_STEPS: TicketStatus[] = ['open', 'in_progress', 'resolved', 'closed'];

export const TicketDetailPane: React.FC<TicketDetailPaneProps> = ({
  ticket,
  currentUser,
  isAdmin,
  isAdminMode,
  onClosePane,
  onEditTicket,
  onDeleteTicket,
  onAdminSaveStatus,
  onNotify,
}) => {
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [adminStatus, setAdminStatus] = useState<TicketStatus>('open');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setReplyText('');
    setMessagesError(null);
    setCopiedSummary(false);
    setMessages([]);
    if (!ticket) {
      return;
    }
    setAdminStatus(ticket.status);
  }, [ticket?.id]);

  useEffect(() => {
    if (!ticket) {
      setMessagesLoading(false);
      return;
    }
    if (ticket.hasPendingWrites) {
      setMessagesLoading(false);
      setMessagesError(null);
      return;
    }

    setMessagesLoading(true);
    const unsub = subscribeTicketMessages(
      ticket.id,
      (items) => {
        setMessages(items);
        setMessagesLoading(false);
        setMessagesError(null);
      },
      (err) => {
        setMessagesError(err.message);
        setMessagesLoading(false);
      }
    );
    return () => unsub();
  }, [ticket?.id, ticket?.hasPendingWrites]);

  useEffect(() => {
    if (!ticket) return;
    setAdminStatus(ticket.status);
  }, [ticket?.status]);

  if (!ticket) {
    return (
      <div className="hidden lg:flex flex-1 flex-col items-center justify-center px-8 text-center bg-slate-50/50 dark:bg-[#0B101B]">
        <div className="max-w-xs space-y-2">
          <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Select a ticket to read
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Use <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">J</span> /{' '}
            <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">K</span> to step through tickets or press{' '}
            <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">N</span> to log a new issue.
          </p>
        </div>
      </div>
    );
  }

  const isOwner = ticket.ownerId === currentUser.uid;
  const showAdminControls = isAdmin && isAdminMode;
  const canOwnerEditOrDelete = isOwner && ticket.status === 'open';
  const canReply = ticket.status !== 'closed' || showAdminControls;
  const currentStepIndex = LIFECYCLE_STEPS.indexOf(ticket.status);
  const sla = getTicketSlaState(ticket);
  const quickReplies = showAdminControls ? ADMIN_QUICK_REPLIES : REQUESTER_QUICK_REPLIES;

  const submitReply = async () => {
    const trimmed = replyText.trim();
    if (trimmed.length < FIELD_LIMITS.MESSAGE_MIN || trimmed.length > FIELD_LIMITS.MESSAGE_MAX) {
      onNotify(`Reply must be 1 to ${FIELD_LIMITS.MESSAGE_MAX} characters.`);
      return;
    }
    setSendingReply(true);
    try {
      const syncState = await addTicketMessage(ticket.id, currentUser, trimmed);
      setReplyText('');
      onNotify(
        syncState === 'queued'
          ? 'Reply saved offline (waiting to sync).'
          : 'Reply sent.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitReply();
  };

  const handleQuickStatus = async (nextStatus: TicketStatus) => {
    if (nextStatus === ticket.status) return;
    setSavingAdmin(true);
    try {
      await onAdminSaveStatus(ticket, nextStatus);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleQuickStatus(adminStatus);
  };

  const handleCopySummary = async () => {
    const summary = [
      `Ticket ${formatTicketRef(ticket.id)} (${STATUS_LABELS[ticket.status]})`,
      `Title: ${ticket.title}`,
      `Category: ${CATEGORY_LABELS[ticket.category]} | Priority: ${PRIORITY_LABELS[ticket.priority]}`,
      `Requester: ${ticket.ownerName}`,
      `Updated: ${formatExactTimestamp(ticket.updatedAt)}`,
      '',
      ticket.description,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
      onNotify(`Copied ${formatTicketRef(ticket.id)} summary.`);
    } catch {
      onNotify('Unable to copy summary.');
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F1623]">
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClosePane}
            aria-label="Back to ticket list"
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {formatTicketRef(ticket.id)}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {CATEGORY_LABELS[ticket.category]}
          </span>
          {ticket.hasPendingWrites && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                <span>Waiting to sync</span>
              </span>
            </>
          )}
        </div>

        {/* Ticket Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            aria-label="Copy ticket summary"
            title="Copy ticket summary"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{copiedSummary ? 'Copied' : 'Copy'}</span>
          </button>

          {canOwnerEditOrDelete && (
            <button
              type="button"
              onClick={() => onEditTicket(ticket)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}

          {canOwnerEditOrDelete && (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    void onDeleteTicket(ticket);
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete ticket"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 leading-snug text-balance">
            {ticket.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {ticket.ownerName}
            </span>
            <span aria-hidden="true">·</span>
            <span>Priority: {PRIORITY_LABELS[ticket.priority]}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                sla.isOverdue
                  ? 'font-medium text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {sla.isActive
                ? sla.isOverdue
                  ? `${sla.ageLabel} (past ${sla.targetLabel})`
                  : `${sla.ageLabel} (${sla.targetLabel})`
                : sla.targetLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Opened {formatExactTimestamp(ticket.createdAt)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Updated {formatExactTimestamp(ticket.updatedAt)}
            </span>
          </div>
        </div>

        {/* Status Progress Bar */}
        <div className="py-3 border-y border-slate-200 dark:border-slate-800 space-y-2">
          <div className="grid grid-cols-4 gap-2">
            {LIFECYCLE_STEPS.map((step, idx) => {
              const reached = idx <= currentStepIndex;
              const isCurrent = idx === currentStepIndex;
              const StepIcon =
                step === 'open'
                  ? Clock
                  : step === 'in_progress'
                    ? PlayCircle
                    : step === 'resolved'
                      ? CheckCircle2
                      : Lock;
              return (
                <div key={step} className="flex flex-col gap-1.5">
                  <div
                    className={`h-1 rounded-full transition-colors ${
                      reached
                        ? step === 'resolved'
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : step === 'closed'
                            ? 'bg-slate-600 dark:bg-slate-400'
                            : 'bg-blue-600 dark:bg-blue-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                  <div
                    className={`flex items-center gap-1 text-[11px] font-medium ${
                      isCurrent
                        ? 'text-slate-900 dark:text-slate-100'
                        : reached
                          ? 'text-slate-600 dark:text-slate-300'
                          : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    <StepIcon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{STATUS_LABELS[step]}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {!showAdminControls && ticket.status !== 'open' && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Editing and deletion are locked because this ticket is {STATUS_LABELS[ticket.status]}.
            </p>
          )}
        </div>

        <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
          {ticket.description}
        </div>

        {/* Admin Status Update Panel (changes ONLY status and updatedAt) */}
        {showAdminControls && (
          <form
            onSubmit={handleAdminSubmit}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Admin Status Control
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {LIFECYCLE_STEPS.filter((st) => st !== ticket.status).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={savingAdmin}
                    onClick={() => void handleQuickStatus(st)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50 cursor-pointer"
                  >
                    Mark {STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <label htmlFor="admin-status-select" className="sr-only">
                  Ticket status
                </label>
                <select
                  id="admin-status-select"
                  value={adminStatus}
                  onChange={(e) => setAdminStatus(e.target.value as TicketStatus)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {LIFECYCLE_STEPS.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={savingAdmin || adminStatus === ticket.status}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingAdmin ? 'Updating...' : 'Update Status'}
              </button>
            </div>
          </form>
        )}

        {/* Messages Thread */}
        <div className="pt-2 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Messages ({messages.length})
          </h3>

          {messagesLoading ? (
            <div className="space-y-3">
              <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            </div>
          ) : messagesError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              Unable to load messages: {messagesError}
            </div>
          ) : messages.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              {ticket.hasPendingWrites
                ? 'Ticket is waiting to sync. Replies will load once synced.'
                : 'No replies yet. Add details or ask a question below.'}
            </p>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => {
                const isTicketOwner = msg.authorId === ticket.ownerId;
                const isSelf = msg.authorId === currentUser.uid;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-3.5 ${
                      !isTicketOwner
                        ? 'border-blue-200/80 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {isSelf ? 'You' : isTicketOwner ? ticket.ownerName : 'Support Staff'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span
                          className={
                            !isTicketOwner
                              ? 'font-medium text-blue-700 dark:text-blue-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {isTicketOwner ? 'Requester' : 'Staff'}
                        </span>
                        {msg.hasPendingWrites && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                              <CloudUpload className="h-3 w-3 shrink-0" />
                              <span>Waiting to sync</span>
                            </span>
                          </>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatRelativeTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {canReply ? (
        <form
          onSubmit={handleReplySubmit}
          className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] shrink-0 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1.5">
              {quickReplies.map((snippet) => (
                <button
                  key={snippet.label}
                  type="button"
                  onClick={() => setReplyText(snippet.text)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {snippet.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
              {replyText.length}/{FIELD_LIMITS.MESSAGE_MAX}
            </span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={replyText}
              maxLength={FIELD_LIMITS.MESSAGE_MAX}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && replyText.trim().length > 0 && !sendingReply) {
                  e.preventDefault();
                  void submitReply();
                }
              }}
              placeholder={
                showAdminControls
                  ? 'Write a staff reply (Ctrl+Enter to send)...'
                  : 'Write a reply (Ctrl+Enter to send)...'
              }
              className="flex-1 min-h-[44px] max-h-32 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
            <button
              type="submit"
              disabled={sendingReply || replyText.trim().length === 0}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 text-white inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          This ticket is closed. Open a new ticket if you still need help.
        </div>
      )}
    </div>
  );
};
