import React, { useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  CloudOff,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { PWAInstallButton } from './PWAControls';

type AuthMode = 'login' | 'signup' | 'reset';

interface AuthGateProps {
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (name: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onGuestSignIn: () => Promise<void>;
  authError: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onGuestSignIn,
  authError,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [busyAction, setBusyAction] = useState<'form' | 'guest' | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setResetSent(false);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSent(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setBusyAction('form');
      try {
        await onPasswordReset(trimmedEmail);
        setResetSent(true);
      } catch {
        // Error surfaced via authError
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setLocalError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      setBusyAction('form');
      try {
        await onEmailSignUp(name.trim(), trimmedEmail, password);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    setBusyAction('form');
    try {
      await onEmailSignIn(trimmedEmail, password);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGuest = async () => {
    setLocalError(null);
    setBusyAction('guest');
    try {
      await onGuestSignIn();
    } finally {
      setBusyAction(null);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] flex flex-col justify-between px-4 py-6 sm:px-10 sm:py-7">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Kanso Desk
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-6 space-y-6 pt-2">
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.12] text-balance">
            Quiet, offline-ready support ticketing.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
            Create support requests, reply in live threads, and work offline without losing changes. Sign in with your email or start immediately as a guest.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="flex items-start gap-3">
              <CloudOff className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Offline Queueing
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Unsent changes show a Waiting to sync badge and upload automatically.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Open-Ticket Control
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Edit or delete your tickets while Open; admins manage status transitions.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Guest Upgrade Ready
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Try guest mode and save your account later without losing tickets.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <BatteryCharging className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Installable PWA
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cached app shell launches reliably even without an internet connection.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 w-full max-w-md lg:ml-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] p-5 sm:p-7 space-y-5">
          {mode !== 'reset' ? (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Reset Password
              </h2>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="min-h-[44px] inline-flex items-center px-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Abdullah Javaid"
                  autoComplete="name"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                required
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="min-h-[44px] -my-2 inline-flex items-center px-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                {displayError}
              </div>
            )}

            {resetSent && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                Password reset email sent to <strong>{email}</strong>. Check your inbox.
              </div>
            )}

            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <Mail className="h-4 w-4" />
              <span>
                {busyAction === 'form'
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In with Email'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Reset Link'}
              </span>
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="mx-3 text-[11px] font-medium text-slate-400">or</span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          <button
            type="button"
            onClick={() => void handleGuest()}
            disabled={busyAction !== null}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <UserRound className="h-4 w-4" />
            <span>{busyAction === 'guest' ? 'Starting guest session...' : 'Continue as Guest'}</span>
          </button>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-5">
        <span>Kanso Desk · Firebase Help Desk</span>
        <span>Student Roll No: S25BDOCS1M01146</span>
      </footer>
    </div>
  );
};
