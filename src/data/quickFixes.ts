import type { Ticket, TicketCategory, TicketPriority } from '../types/helpdesk';

export interface QuickFixArticle {
  id: string;
  category: TicketCategory;
  keywords: string[];
  title: string;
  steps: string[];
}

export const QUICK_FIX_ARTICLES: QuickFixArticle[] = [
  {
    id: 'wifi-campus',
    category: 'technical',
    keywords: ['wifi', 'wi-fi', 'internet', 'network', 'eduroam', 'connect', 'connection', 'disconnect'],
    title: 'Campus Wi-Fi not connecting or dropping',
    steps: [
      'Forget the campus network in Wi-Fi settings and reconnect using your full student email.',
      'Turn off Private/Random MAC address for the campus SSID if the portal keeps rejecting your device.',
      'Check if your device clock is set to automatic date and time.',
    ],
  },
  {
    id: 'portal-login',
    category: 'account',
    keywords: ['login', 'password', 'account', 'portal', 'locked', 'access', 'reset', 'sign'],
    title: 'Locked out of student account or portal',
    steps: [
      'Open the portal in an incognito/private browser window to rule out stale session cookies.',
      'Confirm Caps Lock is off and test your password reset email in Spam/Promotions.',
      'Wait 15 minutes if you hit 5 failed attempts before trying again.',
    ],
  },
  {
    id: 'lms-upload',
    category: 'academic',
    keywords: ['lms', 'assignment', 'upload', 'submit', 'submission', 'course', 'enroll', 'pdf', 'quiz'],
    title: 'LMS file upload failing or timing out',
    steps: [
      'Keep PDFs under 10 MB and remove symbols like #, %, or & from the file name.',
      'Switch from mobile hotspot to stable Wi-Fi before uploading large submissions.',
      'Take a timestamped screenshot of any error code to attach as details in your ticket.',
    ],
  },
  {
    id: 'lab-hardware',
    category: 'other',
    keywords: ['printer', 'print', 'lab', 'workstation', 'monitor', 'keyboard', 'projector', 'software'],
    title: 'Lab workstation or printer issue',
    steps: [
      'Check loose power/display cables or try signing out and back into the workstation.',
      'Write down the exact room number and PC label so technicians can walk straight to it.',
      'If a printer queue is jammed, cancel your stuck job and use the adjacent lab printer.',
    ],
  },
];

export const SLA_HOURS: Record<TicketPriority, number> = {
  high: 2,
  medium: 8,
  low: 24,
};

export const SLA_LABELS: Record<TicketPriority, string> = {
  high: '2h target',
  medium: '8h target',
  low: '24h target',
};

export function getTicketSlaState(ticket: Ticket): {
  isActive: boolean;
  isOverdue: boolean;
  ageLabel: string;
  targetLabel: string;
} {
  const isActive = ticket.status === 'open' || ticket.status === 'in_progress';
  const targetHours = SLA_HOURS[ticket.priority];
  const targetLabel = SLA_LABELS[ticket.priority];

  if (!ticket.createdAt) {
    return {
      isActive,
      isOverdue: false,
      ageLabel: 'Just opened',
      targetLabel,
    };
  }

  const elapsedMs = Math.max(0, Date.now() - ticket.createdAt.getTime());
  const elapsedMin = Math.floor(elapsedMs / 60000);
  const elapsedHours = elapsedMs / 3600000;

  let ageLabel = 'Just opened';
  if (elapsedMin >= 1 && elapsedMin < 60) {
    ageLabel = `${elapsedMin}m old`;
  } else if (elapsedHours >= 1 && elapsedHours < 24) {
    ageLabel = `${Math.floor(elapsedHours)}h old`;
  } else if (elapsedHours >= 24) {
    ageLabel = `${Math.floor(elapsedHours / 24)}d old`;
  }

  return {
    isActive,
    isOverdue: isActive && elapsedHours > targetHours,
    ageLabel,
    targetLabel,
  };
}

export const ADMIN_QUICK_REPLIES: Array<{ label: string; text: string }> = [
  {
    label: 'Ask for room/details',
    text: 'Thanks for reporting this. Could you share your exact room/device name and any error code shown on screen?',
  },
  {
    label: 'Working on it',
    text: 'We have picked up your ticket and are checking this now. We will update you here shortly.',
  },
  {
    label: 'Confirm fix',
    text: 'This issue has been fixed on our end. Please test it again and reply here if anything is still off.',
  },
];

export const REQUESTER_QUICK_REPLIES: Array<{ label: string; text: string }> = [
  {
    label: 'Follow up',
    text: 'Checking in for an update when you get a moment. Let me know if you need more details from my side.',
  },
  {
    label: 'Confirmed fixed',
    text: 'Tested again and everything is working now. You can go ahead and close this ticket.',
  },
];

export function matchQuickFix(title: string, description: string, category: TicketCategory): QuickFixArticle | null {
  const combined = `${title} ${description}`.toLowerCase().trim();
  if (combined.length < 3) return null;

  let best: QuickFixArticle | null = null;
  let bestScore = 0;

  for (const article of QUICK_FIX_ARTICLES) {
    let score = 0;
    for (const kw of article.keywords) {
      if (combined.includes(kw)) {
        score += 2;
      }
    }
    if (article.category === category && score > 0) {
      score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = article;
    }
  }

  return bestScore >= 2 ? best : null;
}
