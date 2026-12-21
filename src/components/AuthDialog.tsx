import { useEffect, useState } from 'react';
import { LogIn, UserPlus, X } from 'lucide-react';
import {
  ApiError,
  fetchAuthStatus,
  loginAccount,
  registerAccount,
  type AuthStatus,
} from '../lib/auth';
import { useSnackbar } from './expressive/SnackbarProvider';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
}

const ERROR_LABELS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Invalid email/username or password.',
  EMAIL_TAKEN: 'An account with this email already exists.',
  USERNAME_TAKEN: 'This username is already taken.',
  IDENTITY_CONFLICT: 'That identifier is already used by another account.',
  REGISTRATION_DISABLED: 'Public registration is disabled on this server.',
  INVALID_INPUT: 'Please check the form fields and try again.',
};

export function AuthDialog({ open, onClose }: AuthDialogProps) {
  const { showSnackbar } = useSnackbar();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let active = true;
    fetchAuthStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
        if (!next.allowRegistration) setMode('login');
      })
      .catch(() => {
        if (active) setStatus({ allowRegistration: true });
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const registrationAllowed = status?.allowRegistration !== false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') {
        if (password.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        const user = await registerAccount({ identifier, password, name });
        showSnackbar({ message: `Account created. Signed in as ${user.name}.`, tone: 'success' });
      } else {
        const user = await loginAccount(identifier, password);
        showSnackbar({ message: `Signed in as ${user.name}.`, tone: 'success' });
      }
      setPassword('');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(ERROR_LABELS[err.code ?? ''] ?? err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="auth-dialog-title" className="font-display text-base font-semibold text-slate-900">
            {mode === 'login' ? 'Sign in to Workdesk' : 'Create your account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in
            </button>
            <button
              type="button"
              disabled={!registrationAllowed}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Register
            </button>
          </div>

          {!registrationAllowed && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Public registration is disabled on this server.
            </p>
          )}

          <div className="space-y-3">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Display name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  placeholder="Ada Lovelace"
                  className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
                />
              </div>
            )}
            <div>
              <label htmlFor="auth-identifier" className="block text-xs font-medium text-slate-700 mb-1">
                Email or username
              </label>
              <input
                id="auth-identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                placeholder="you@example.com"
                className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <p className="text-[11px] leading-relaxed text-slate-500">
            Signing in connects documents and comments to your account on this server. You can keep using the
            workspace in demo mode without an account.
          </p>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-200/60 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !identifier.trim() || !password}
            className="px-4 py-1.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </div>
      </form>
    </div>
  );
}
