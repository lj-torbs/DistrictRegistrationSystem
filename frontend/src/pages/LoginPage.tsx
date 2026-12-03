import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, ClipboardList, KeyRound, Lock, Mail } from 'lucide-react';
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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
    '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      toast.success('Welcome back!', 'Signed in to ZoneID Admin Panel.');
      navigate(from, { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to sign in. Check your credentials.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setEmail('admin@nemd.org');
    setPassword('admin123');
    setError(null);
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden px-4 py-10 sm:px-6 lg:px-8">
      {/* Radiant background sunbeam wash */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_60%_at_85%_5%,rgba(253,224,71,0.34),transparent_65%),radial-gradient(ellipse_60%_50%_at_10%_95%,rgba(196,120,18,0.18),transparent_65%)]" />

      <div className="mx-auto w-full max-w-md">
        {/* Main Card with SIDLAK 2026 Banner Header */}
        <div className="fi-card overflow-hidden shadow-xl shadow-amber-900/10">
          <div className="relative">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="h-40 w-full object-cover"
            />
            <div className="h-1 w-full bg-gradient-to-r from-[#8f4e0c] via-[#f5c542] to-[#fef08a]" />
          </div>

          <div className="p-7 sm:p-8">
            <div className="mb-6 text-center">
              <h1 className="font-display text-xl font-extrabold tracking-wide text-[#5a3208]">
                Staff Registration Portal
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                NEMD Youth Convention • Sign in to manage delegates &amp; churches
              </p>
            </div>

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="fi-label">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@nemd.org"
                  className="fi-input pl-9"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="fi-label">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="fi-input pl-9"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="fi-btn-primary mt-2 w-full py-2.5"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {/* Demo credentials helper */}
          <div className="mt-5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                Default Demo Credentials
              </div>
              <button
                type="button"
                onClick={fillDemo}
                className="rounded-md bg-amber-600/10 px-2 py-0.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-600/20"
              >
                Auto-fill
              </button>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-amber-800">
              <span>admin@nemd.org</span>
              <span>admin123</span>
            </div>
          </div>

          <p className="mt-5 text-center text-sm text-stone-600">
            Need a staff account?{' '}
            <Link
              to="/register"
              className="font-semibold text-amber-700 hover:text-amber-800"
            >
              Create account
            </Link>
          </p>
          </div>
        </div>

        {/* Public Pre-registration CTA */}
        <div className="mt-5 rounded-2xl border border-amber-200/80 bg-white/90 p-4 text-center shadow-sm backdrop-blur-sm">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row sm:text-left">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Registering as a Delegate?
                </p>
                <p className="text-xs text-slate-500">
                  No login required for online pre-registration.
                </p>
              </div>
            </div>
            <Link
              to="/pre-registration"
              className="fi-btn-secondary shrink-0 px-3 py-1.5 text-xs"
            >
              Open Form
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
