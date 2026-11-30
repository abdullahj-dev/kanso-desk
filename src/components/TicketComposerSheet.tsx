import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, LifeBuoy, X } from 'lucide-react';
import { matchQuickFix } from '../data/quickFixes';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  CATEGORY_LABELS,
  FIELD_LIMITS,
  formatTicketRef,
  PRIORITY_LABELS,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
} from '../types/helpdesk';

interface TicketComposerSheetProps {
  isOpen: boolean;
  editingTicket?: Ticket | null;
  existingTickets: Ticket[];
  ecoMode: boolean;
  onClose: () => void;
  onSolvedSelfHelp?: () => void;
  onSubmit: (data: {
    title: string;
    description: string;
    category: TicketCategory;
    priority: TicketPriority;
  }) => Promise<void>;
}

const TEMPLATES: Array<{
  label: string;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
}> = [
  {
    label: 'Wi-Fi or Lab PC',
    category: 'technical',
    priority: 'high',
    title: 'Lab workstation or Wi-Fi connection problem',
    description:
      'Room / Seat:\nDevice or OS:\nError message on screen:\nWhat I already tried:',
  },
  {
    label: 'Account & Portal',
    category: 'account',
    priority: 'high',
    title: 'Cannot sign in to student portal or email',
    description:
      'Account email:\nBrowser or app used:\nExact error message:',
  },
  {
    label: 'LMS & Courses',
    category: 'academic',
    priority: 'medium',
    title: 'Course enrollment or assignment upload issue',
    description:
      'Course code:\nAssignment or portal section:\nWhat happened:',
  },
  {
    label: 'Hardware / Other',
    category: 'other',
    priority: 'low',
    title: 'General campus support request',
    description: 'Location and details of what you need:',
  },
];

export const TicketComposerSheet: React.FC<TicketComposerSheetProps> = ({
  isOpen,
  editingTicket,
  existingTickets,
  ecoMode,
  onClose,
  onSolvedSelfHelp,
  onSubmit,
}) => {
  const reducedMotion = useReducedMotion(ecoMode);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TicketCategory>('technical');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dismissedFixId, setDismissedFixId] = useState<string | null>(null);

  const [dragY, setDragY] = useState(0);
  const dragStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTicket) {
      setTitle(editingTicket.title);
      setDescription(editingTicket.description);
      setCategory(editingTicket.category);
      setPriority(editingTicket.priority);
    } else {
      setTitle('');
      setDescription('');
      setCategory('technical');
      setPriority('medium');
    }
    setError(null);
    setSubmitting(false);
    setDismissedFixId(null);
    setDragY(0);
  }, [isOpen, editingTicket]);

  const possibleDuplicate = useMemo(() => {
    if (editingTicket) return null;
    const words = title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (words.length < 2) return null;
    return existingTickets.find((t) => {
      if (t.status === 'closed') return false;
      const lower = t.title.toLowerCase();
      const hits = words.filter((w) => lower.includes(w)).length;
      return hits >= 2;
    });
  }, [title, existingTickets, editingTicket]);

  const matchedFix = useMemo(() => {
    if (editingTicket) return null;
    const fix = matchQuickFix(title, description, category);
    if (!fix || fix.id === dismissedFixId) return null;
    return fix;
  }, [title, description, category, editingTicket, dismissedFixId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();

    if (trimmedTitle.length < FIELD_LIMITS.TITLE_MIN || trimmedTitle.length > FIELD_LIMITS.TITLE_MAX) {
      setError(`Title must be between ${FIELD_LIMITS.TITLE_MIN} and ${FIELD_LIMITS.TITLE_MAX} characters.`);
      return;
    }
    if (
      trimmedDesc.length < FIELD_LIMITS.DESCRIPTION_MIN ||
      trimmedDesc.length > FIELD_LIMITS.DESCRIPTION_MAX
    ) {
      setError(
        `Description must be between ${FIELD_LIMITS.DESCRIPTION_MIN} and ${FIELD_LIMITS.DESCRIPTION_MAX} characters.`
      );
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        title: trimmedTitle,
        description: trimmedDesc,
        category,
        priority,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save ticket.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-sheet-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          transform: dragY > 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
        }}
        className={`w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[92vh] flex flex-col ${
          reducedMotion ? '' : 'transition-transform duration-150 ease-out'
        }`}
      >
        <div
          className="sm:hidden pt-3 pb-2 flex justify-center touch-none cursor-grab"
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              dragStartYRef.current = e.touches[0].clientY;
            }
          }}
          onTouchMove={(e) => {
            if (dragStartYRef.current === null || e.touches.length !== 1) return;
            const delta = Math.max(0, e.touches[0].clientY - dragStartYRef.current);
            setDragY(reducedMotion ? (delta > 60 ? 80 : 0) : Math.min(220, delta));
          }}
          onTouchEnd={() => {
            const finalY = dragY;
            dragStartYRef.current = null;
            setDragY(0);
            if (finalY > 90) {
              onClose();
            }
          }}
        >
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="composer-sheet-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {editingTicket
                ? `Edit ${formatTicketRef(editingTicket.id)}`
                : 'New Support Ticket'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {editingTicket
                ? 'Updates save right away or wait in your offline queue until you reconnect.'
                : 'Share what happened and where it occurred so staff can fix it faster.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket composer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {!editingTicket && (
            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Start from a template
              </span>
              <div className="flex flex-wrap gap-2">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setTitle(tpl.title);
                      setDescription(tpl.description);
                      setCategory(tpl.category);
                      setPriority(tpl.priority);
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 dark:hover:border-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="ticket-title"
                className="text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Title
              </label>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {title.length}/{FIELD_LIMITS.TITLE_MAX}
              </span>
            </div>
            <input
              id="ticket-title"
              type="text"
              value={title}
              maxLength={FIELD_LIMITS.TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary (3 to 100 chars)"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
            {possibleDuplicate && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Similar active ticket: <strong>{formatTicketRef(possibleDuplicate.id)}</strong>:{' '}
                  {possibleDuplicate.title}
                </span>
              </div>
            )}
          </div>

          {matchedFix && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
                  <LifeBuoy className="h-4 w-4 shrink-0" />
                  <p className="text-xs font-semibold">
                    Try this quick fix first: {matchedFix.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedFixId(matchedFix.id)}
                  aria-label="Dismiss quick fix"
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer shrink-0"
                >
                  Hide
                </button>
              </div>
              <ol className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-decimal list-inside leading-relaxed">
                {matchedFix.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onSolvedSelfHelp?.();
                    onClose();
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>This fixed my issue</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedFixId(matchedFix.id)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Still need support
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ticket-category"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Category
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {(Object.keys(CATEGORY_LABELS) as TicketCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                Priority
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                {(['low', 'medium', 'high'] as TicketPriority[]).map((prio) => (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => setPriority(prio)}
                    className={`min-h-[44px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      priority === prio
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {PRIORITY_LABELS[prio]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="ticket-description"
                className="text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Description
              </label>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {description.length}/{FIELD_LIMITS.DESCRIPTION_MAX}
              </span>
            </div>
            <textarea
              id="ticket-description"
              rows={5}
              value={description}
              maxLength={FIELD_LIMITS.DESCRIPTION_MAX}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include room/device details, error text, and steps you already tried..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
              required
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'Saving...' : editingTicket ? 'Save Changes' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
