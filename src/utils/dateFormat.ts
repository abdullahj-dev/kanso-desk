import {
  CATEGORY_LABELS,
  formatTicketRef,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Ticket,
} from '../types/helpdesk';

export function formatRelativeTime(date: Date | null | undefined): string {
  if (!date) return 'Just now';
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));

  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatExactTimestamp(date: Date | null | undefined): string {
  if (!date) return 'Pending timestamp';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportTicketsToCSV(tickets: Ticket[], filenamePrefix: string): void {
  if (tickets.length === 0) return;

  const headers = [
    'Reference',
    'Title',
    'Status',
    'Priority',
    'Category',
    'Requester',
    'Created At',
    'Updated At',
    'Sync State',
  ];

  const rows = tickets.map((t) => [
    formatTicketRef(t.id),
    t.title,
    STATUS_LABELS[t.status],
    PRIORITY_LABELS[t.priority],
    CATEGORY_LABELS[t.category],
    t.ownerName,
    t.createdAt ? t.createdAt.toISOString() : '',
    t.updatedAt ? t.updatedAt.toISOString() : '',
    t.hasPendingWrites ? 'Waiting to sync' : 'Synced',
  ]);

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(',')),
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filenamePrefix}-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
