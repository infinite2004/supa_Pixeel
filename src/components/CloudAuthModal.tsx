import React, { useEffect, useState } from 'react';
import { Cloud, KeyRound, Lock, Mail, Sparkles, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type AuthMode = 'signin' | 'signup' | 'magic' | 'reset' | 'update_password';

interface CloudAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialMode?: AuthMode;
}

export const CloudAuthModal: React.FC<CloudAuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'signin',
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setNotice(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'update_password') {
        if (password.length < 10) {
          throw new Error('New password must be at least 10 characters.');
        }
        const { error: updateErr } = await supabase.auth.updateUser({ password });
        if (updateErr) throw updateErr;
        onSuccess();
        onClose();
        return;
      }

      const cleanEmail = email.trim();
      if (!cleanEmail) {
        throw new Error('Enter a valid email address.');
      }

      if (mode === 'magic') {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { emailRedirectTo: window.location.origin },
        });
        if (otpErr) throw otpErr;
        setNotice('Magic sign-in link sent. Check your inbox and open the link to sign in.');
      } else if (mode === 'reset') {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin,
        });
        if (resetErr) throw resetErr;
        setNotice('Password reset link sent. Check your email to choose a new password.');
      } else if (mode === 'signin') {
        if (password.length < 10) {
          throw new Error('Enter a password with at least 10 characters.');
        }
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInErr) throw signInErr;
        onSuccess();
        onClose();
      } else {
        if (password.length < 10) {
          throw new Error('Use at least 10 characters for your account password.');
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (signUpErr) throw signUpErr;
        if (data.session) {
          onSuccess();
          onClose();
        } else {
          setNotice('Account created. Confirm your email address from your inbox, then sign in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-orange-600" />
            <h2 id="cloud-auth-title" className="text-base font-semibold text-zinc-900">
              {!isSupabaseConfigured
                ? 'Connect Supabase'
                : mode === 'update_password'
                  ? 'Set New Password'
                  : 'Cloud Library Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="p-6 space-y-4 text-sm text-zinc-600">
            <p>
              Supabase integration is wired and ready. Add your project&apos;s public keys to{' '}
              <code className="font-mono text-xs bg-zinc-100 px-1.5 py-0.5 rounded text-zinc-900">
                .env
              </code>{' '}
              (or AI Studio Secrets) and run the SQL migrations to activate cloud saves and community sharing:
            </p>
            <div className="rounded-xl bg-zinc-950 text-zinc-100 p-4 font-mono text-xs space-y-1.5 overflow-x-auto">
              <div>VITE_SUPABASE_URL=https://&lt;project-id&gt;.supabase.co</div>
              <div>VITE_SUPABASE_ANON_KEY=sb_publishable_...</div>
            </div>
            <p className="text-xs text-zinc-500">
              Use only your publishable key in the browser (never your secret key). SQL migrations are in{' '}
              <code className="font-mono text-zinc-800">supabase/migrations/</code>. Until configured, previews save locally.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {mode !== 'update_password' && (
              <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-lg">
                {(
                  [
                    ['signin', 'Password'],
                    ['magic', 'Magic Link'],
                    ['signup', 'Sign Up'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchMode(key)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      mode === key
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {mode !== 'update_password' && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-700 mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900 focus:bg-white"
                  />
                </div>
              </div>
            )}

            {(mode === 'signin' || mode === 'signup' || mode === 'update_password') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="text-xs font-medium text-zinc-700">
                    {mode === 'update_password' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs text-zinc-500 hover:text-orange-600 transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={10}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 10 characters"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900 focus:bg-white"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <p className="text-xs text-zinc-500">
                Enter your account email and we will send a password recovery link.{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-zinc-900 underline cursor-pointer"
                >
                  Back to sign in
                </button>
              </p>
            )}

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {error}
              </p>
            )}

            {notice && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {mode === 'magic' ? (
                <Sparkles className="w-4 h-4" />
              ) : mode === 'reset' || mode === 'update_password' ? (
                <KeyRound className="w-4 h-4" />
              ) : null}
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In to Cloud Library'
                    : mode === 'signup'
                      ? 'Create Cloud Account'
                      : mode === 'magic'
                        ? 'Send Magic Sign-In Link'
                        : mode === 'reset'
                          ? 'Send Password Reset Link'
                          : 'Update Password'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
