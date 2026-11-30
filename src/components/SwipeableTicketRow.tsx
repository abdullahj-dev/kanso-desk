import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudUpload,
  Edit3,
  Lock,
  PlayCircle,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatTicketRef,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Ticket,
  type TicketStatus,
} from '../types/helpdesk';
import { getTicketSlaState } from '../data/quickFixes';
import { formatRelativeTime } from '../utils/dateFormat';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface SwipeableTicketRowProps {
  ticket: Ticket;
  isSelected: boolean;
  isAdminView: boolean;
  ecoMode: boolean;
  onSelect: (ticket: Ticket) => void;
  onQuickAdvance?: (ticket: Ticket, nextStatus: TicketStatus) => void;
  onQuickEdit?: (ticket: Ticket) => void;
  onQuickDelete?: (ticket: Ticket) => void;
}

function getStatusPresentation(status: TicketStatus) {
  switch (status) {
    case 'open':
      return {
        icon: Clock,
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'in_progress':
      return {
        icon: PlayCircle,
        textClass: 'text-blue-700 dark:text-blue-400',
      };
    case 'resolved':
      return {
        icon: CheckCircle2,
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'closed':
      return {
        icon: Lock,
        textClass: 'text-slate-500 dark:text-slate-400',
      };
  }
}

export const SwipeableTicketRow: React.FC<SwipeableTicketRowProps> = ({
  ticket,
  isSelected,
  isAdminView,
  ecoMode,
  onSelect,
  onQuickAdvance,
  onQuickEdit,
  onQuickDelete,
}) => {
  const reducedMotion = useReducedMotion(ecoMode);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipingHorizontalRef = useRef(false);
  const suppressClickRef = useRef(false);

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (isSelected && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isSelected]);

  const nextAdminStatus: TicketStatus | null =
    ticket.status === 'open'
      ? 'in_progress'
      : ticket.status === 'in_progress'
        ? 'resolved'
        : ticket.status === 'resolved'
          ? 'closed'
          : null;

  const canAdvance = isAdminView && nextAdminStatus !== null;
  const canOwnerEdit = !isAdminView && ticket.status === 'open';
  const canOwnerDelete = !isAdminView && ticket.status === 'open';
  const swipeEnabled = canAdvance || canOwnerEdit || canOwnerDelete;

  const statusMeta = getStatusPresentation(ticket.status);
  const StatusIcon = statusMeta.icon;
  const sla = getTicketSlaState(ticket);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeEnabled || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    swipingHorizontalRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeEnabled || !touchStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;

    if (!swipingHorizontalRef.current) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        touchStartRef.current = null;
        return;
      }
      if (Math.abs(dx) > 12) {
        swipingHorizontalRef.current = true;
        setIsDragging(true);
      } else {
        return;
      }
    }

    const minX = canOwnerDelete ? -110 : 0;
    const maxX = canAdvance || canOwnerEdit ? 110 : 0;
    const clamped = Math.max(minX, Math.min(maxX, dx));
    setDragX(reducedMotion ? (clamped > 40 ? 64 : clamped < -40 ? -64 : 0) : clamped);
  };

  const handleTouchEnd = () => {
    if (!swipingHorizontalRef.current) {
      touchStartRef.current = null;
      return;
    }

    const finalX = dragX;
    touchStartRef.current = null;
    swipingHorizontalRef.current = false;
    setIsDragging(false);
    setDragX(0);

    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);

    if (finalX > 72) {
      if (canAdvance && nextAdminStatus && onQuickAdvance) {
        onQuickAdvance(ticket, nextAdminStatus);
      } else if (canOwnerEdit && onQuickEdit) {
        onQuickEdit(ticket);
      }
    } else if (finalX < -72 && canOwnerDelete && onQuickDelete) {
      onQuickDelete(ticket);
    }
  };

  const rightHintOpacity = dragX > 16 ? Math.min(1, dragX / 72) : 0;
  const leftHintOpacity = dragX < -16 ? Math.min(1, Math.abs(dragX) / 72) : 0;

  return (
    <div
      ref={rowRef}
      className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80"
    >
      {swipeEnabled && (
        <div className="absolute inset-0 flex items-center justify-between px-4 pointer-events-none select-none bg-slate-50 dark:bg-slate-900/70">
          <div
            style={{ opacity: rightHintOpacity }}
            className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400"
          >
            {canAdvance && nextAdminStatus ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Mark {STATUS_LABELS[nextAdminStatus]}</span>
              </>
            ) : canOwnerEdit ? (
              <>
                <Edit3 className="h-4 w-4" />
                <span>Edit Ticket</span>
              </>
            ) : null}
          </div>

          <div
            style={{ opacity: leftHintOpacity }}
            className="flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {canOwnerDelete && (
              <>
                <span>Delete</span>
                <Trash2 className="h-4 w-4" />
              </>
            )}
          </div>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={() => {
          if (!suppressClickRef.current) onSelect(ticket);
        }}
        role="button"
        tabIndex={0}
        aria-selected={isSelected}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(ticket);
          }
        }}
        style={{
          transform: dragX !== 0 ? `translate3d(${dragX}px, 0, 0)` : undefined,
        }}
        className={`relative z-10 w-full text-left px-3.5 sm:px-5 py-3 touch-pan-y cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
          isDragging || reducedMotion ? '' : 'transition-transform duration-150 ease-out'
        } ${
          isSelected
            ? 'bg-blue-50/75 dark:bg-blue-950/35'
            : 'bg-white dark:bg-[#0F1623] hover:bg-slate-50 dark:hover:bg-slate-800/40'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 py-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {formatTicketRef(ticket.id)}
              </span>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {ticket.title}
              </h3>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
                <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{STATUS_LABELS[ticket.status]}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  ticket.priority === 'high'
                    ? 'font-medium text-amber-700 dark:text-amber-400'
                    : ''
                }
              >
                {PRIORITY_LABELS[ticket.priority]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{CATEGORY_LABELS[ticket.category]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                {formatRelativeTime(ticket.updatedAt || ticket.createdAt)}
              </span>
              {sla.isOverdue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-rose-600 dark:text-rose-400">
                    Past {sla.targetLabel}
                  </span>
                </>
              )}
              {isAdminView && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[120px]">{ticket.ownerName}</span>
                </>
              )}
              {ticket.hasPendingWrites && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                    <CloudUpload className="h-3 w-3 shrink-0" />
                    <span>Waiting to sync</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Visible 44x44px button alternatives to swipe gestures */}
          <div
            className="flex items-center shrink-0 -mr-1.5"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {canAdvance && nextAdminStatus && onQuickAdvance && (
              <button
                type="button"
                onClick={() => onQuickAdvance(ticket, nextAdminStatus)}
                aria-label={`Mark ${formatTicketRef(ticket.id)} ${STATUS_LABELS[nextAdminStatus]}`}
                title={`Mark ${STATUS_LABELS[nextAdminStatus]}`}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
              </button>
            )}

            {canOwnerEdit && onQuickEdit && (
              <button
                type="button"
                onClick={() => onQuickEdit(ticket)}
                aria-label={`Edit ${formatTicketRef(ticket.id)}`}
                title="Edit ticket"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}

            {canOwnerDelete && onQuickDelete && (
              <button
                type="button"
                onClick={() => onQuickDelete(ticket)}
                aria-label={`Delete ${formatTicketRef(ticket.id)}`}
                title="Delete ticket"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}

            <ChevronRight className="h-4 w-4 text-slate-300 dark:text-slate-600 lg:hidden ml-0.5 pointer-events-none" />
          </div>
        </div>
      </div>
    </div>
  );
};
