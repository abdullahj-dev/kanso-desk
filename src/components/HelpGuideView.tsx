import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BatteryCharging,
  Check,
  Copy,
  Keyboard,
  LifeBuoy,
  LogOut,
  MailCheck,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  UserPlus,
} from 'lucide-react';
import { QUICK_FIX_ARTICLES } from '../data/quickFixes';
import { CATEGORY_LABELS } from '../types/helpdesk';
import { PWAInstallButton } from './PWAControls';

interface HelpGuideViewProps {
  user: User;
  isAdmin: boolean;
  darkMode: boolean;
  ecoMode: boolean;
  unsyncedCount?: number;
  signingOut?: boolean;
  onToggleDarkMode: () => void;
  onToggleEcoMode: () => void;
  onOpenSaveAccount: () => void;
  onResendVerification: () => Promise<void>;
  onSignOut: () => void | Promise<void>;
  onNotify: (message: string) => void;
}

export const HelpGuideView: React.FC<HelpGuideViewProps> = ({
  user,
  isAdmin,
  darkMode,
  ecoMode,
  unsyncedCount = 0,
  signingOut = false,
  onToggleDarkMode,
  onToggleEcoMode,
  onOpenSaveAccount,
  onResendVerification,
  onSignOut,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Unable to copy UID.');
    }
  };

  const handleVerifyEmail = async () => {
    setSendingVerify(true);
    try {
      await onResendVerification();
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Account & Help Center
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your account info, display settings, quick self-help checklists, and shortcuts.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user.isAnonymous ? 'Guest Session' : user.displayName || 'Signed-in User'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.isAnonymous ? 'Temporary guest account' : user.email}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
              {isAdmin ? 'Admin' : user.isAnonymous ? 'Guest' : 'Member'}
            </span>
          </div>

          {user.isAnonymous && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-2.5">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Link Google or an email and password so you keep your existing tickets if you log out.
              </p>
              <button
                type="button"
                onClick={onOpenSaveAccount}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Save my account</span>
              </button>
            </div>
          )}

          {!user.isAnonymous && !user.emailVerified && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex items-center justify-between gap-3">
              <p className="text-xs text-amber-800 dark:text-amber-200">
                Email not verified yet.
              </p>
              <button
                type="button"
                disabled={sendingVerify}
                onClick={() => void handleVerifyEmail()}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MailCheck className="h-3.5 w-3.5" />
                <span>{sendingVerify ? 'Sending...' : 'Verify Email'}</span>
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Firebase UID</p>
                <p className="font-mono text-xs text-slate-700 dark:text-slate-300 truncate">
                  {user.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUid()}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Admin access is granted when a document exists at <span className="font-mono">admins/{'{uid}'}</span> in Firestore.
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <PWAInstallButton />
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void onSignOut()}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>
                {signingOut
                  ? 'Signing out...'
                  : unsyncedCount > 0
                    ? `Sign Out (${unsyncedCount} unsynced)`
                    : 'Sign Out'}
              </span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Display & Battery Saver
          </h3>
          <div className="space-y-3">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="w-full min-h-[48px] flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                {darkMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                <span>Theme</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {darkMode ? 'Dark' : 'Light'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleEcoMode}
              className="w-full min-h-[48px] flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                <BatteryCharging className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Battery Saver</span>
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {ecoMode ? 'On (animations off)' : 'Off'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Common Self-Service Quick Fixes */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
          <LifeBuoy className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="font-display text-sm font-semibold">
            Common Fixes Before Opening a Ticket
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {QUICK_FIX_ARTICLES.map((article) => (
            <div
              key={article.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {article.title}
                </p>
                <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
                  {CATEGORY_LABELS[article.category]}
                </span>
              </div>
              <ol className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside leading-relaxed">
                {article.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 space-y-3">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <Smartphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold">Touch Gestures</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            <li>
              <strong className="text-slate-800 dark:text-slate-200">Swipe Right on a Ticket:</strong>{' '}
              Edit your Open ticket (or move to the next status in Admin Queue).
            </li>
            <li>
              <strong className="text-slate-800 dark:text-slate-200">Swipe Left on a Ticket:</strong>{' '}
              Delete your Open ticket after confirmation.
            </li>
            <li>
              <strong className="text-slate-800 dark:text-slate-200">Drag Down on Sheet:</strong>{' '}
              Close the ticket composer with one thumb.
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 space-y-3">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <Keyboard className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold">Keyboard Shortcuts</h3>
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span>Next / Previous ticket</span>
            <span className="font-mono text-right text-slate-800 dark:text-slate-200">J / K or ↑ / ↓</span>
            <span>Edit selected open ticket</span>
            <span className="font-mono text-right text-slate-800 dark:text-slate-200">E</span>
            <span>Create new ticket</span>
            <span className="font-mono text-right text-slate-800 dark:text-slate-200">N</span>
            <span>Focus search box</span>
            <span className="font-mono text-right text-slate-800 dark:text-slate-200">/</span>
            <span>Close drawer or modal</span>
            <span className="font-mono text-right text-slate-800 dark:text-slate-200">Esc</span>
          </div>
        </div>
      </div>
    </div>
  );
};
