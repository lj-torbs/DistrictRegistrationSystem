import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ClipboardList,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../api/client';

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      toast.success('Welcome back!', 'Signed in to SIDLAK 2026 Admin.');
      navigate(from, { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to sign in. Check your credentials.';
      setError(msg);
      setAttempt((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      {/* Static warm background (no animated blur layers) */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_60%_at_85%_5%,rgba(253,224,71,0.28),transparent_65%),radial-gradient(ellipse_60%_50%_at_10%_95%,rgba(196,120,18,0.14),transparent_65%)]" />

      <div className="mx-auto w-full max-w-md">
        {/* Main Card with Full Uncropped Banner + Official NEMD Logo */}
        <div className="fi-card overflow-hidden shadow-xl shadow-amber-900/10">
          <div className="relative bg-[#2b1706]">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="aspect-[1024/379] w-full object-cover"
            />
            <div className="h-1 w-full bg-gradient-to-r from-[#8f4e0c] via-[#f5c542] to-[#fef08a]" />
          </div>

          <div className="px-7 pb-7 pt-0 sm:px-8 sm:pb-8">
            {/* Overlapping Official NEMD Alliance Youth Logo */}
            <div className="relative -mt-10 mb-3 flex justify-center">
              <div className="rounded-full bg-white p-1 shadow-md ring-1 ring-amber-200/80">
                <img
                  src="/nemd-logo.png"
                  alt="NEMD Alliance Youth Official Logo"
                  className="h-20 w-20 rounded-full object-contain"
                />
              </div>
            </div>

            <div className="mb-6 text-center">
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-800/75">
                NEMD Alliance Youth
              </p>
              <h1 className="mt-0.5 font-display text-xl font-extrabold tracking-wide text-[#5a3208]">
                Staff Registration Portal
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Sign in to manage delegates, pre-registrations &amp; church checklist
              </p>
            </div>

            {error && (
              <div
                key={attempt}
                role="alert"
                className="login-shake mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="username" className="fi-label">
                  Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="username"
                    type="text"
                    required
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your username"
                    className="fi-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="fi-label">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="fi-input pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fi-btn-primary mt-2 w-full py-2.5"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-stone-500">
              Staff accounts are provisioned by system administrators.
            </p>
          </div>
        </div>

        {/* Public Pre-registration CTA */}
        <div className="mt-4 rounded-2xl border border-amber-200/80 bg-white/90 p-4 shadow-sm">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row sm:text-left">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <ClipboardList className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  Registering as a Delegate?
                </p>
                <p className="text-xs text-stone-500">
                  No login required for online pre-registration.
                </p>
              </div>
            </div>
            <Link
              to="/pre-registration"
              className="fi-btn-secondary shrink-0 px-3.5 py-1.5 text-xs"
            >
              Open Form
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
