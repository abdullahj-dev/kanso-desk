export type TicketCategory = 'technical' | 'account' | 'academic' | 'other';
export type TicketPriority = 'low' | 'medium' | 'high';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export const FIELD_LIMITS = {
  OWNER_NAME_MAX: 60,
  TITLE_MIN: 3,
  TITLE_MAX: 100,
  DESCRIPTION_MIN: 1,
  DESCRIPTION_MAX: 2000,
  MESSAGE_MIN: 1,
  MESSAGE_MAX: 1000,
} as const;

export interface Ticket {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
  hasPendingWrites: boolean;
}

export interface TicketMessage {
  id: string;
  authorId: string;
  text: string;
  createdAt: Date | null;
  hasPendingWrites: boolean;
}

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  technical: 'Technical',
  account: 'Account',
  academic: 'Academic',
  other: 'Other',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export function formatTicketRef(id: string): string {
  return `#${id.slice(0, 6).toUpperCase()}`;
}
