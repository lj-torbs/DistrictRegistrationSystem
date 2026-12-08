import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MapPin,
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
    <div className="min-h-screen bg-[#fffbf0] lg:grid lg:grid-cols-12">
      {/* Left Brand Showcase Panel (static warm bronze-gold, zero animated blur) */}
      <aside className="relative flex flex-col justify-between bg-gradient-to-br from-[#472205] via-[#753e0a] to-[#a85f0c] px-6 py-8 text-white sm:px-10 lg:col-span-6 lg:px-12 lg:py-12">
        {/* Top Official Identity */}
        <div className="flex items-center gap-3.5">
          <div className="rounded-full bg-white p-0.5 shadow-md ring-2 ring-amber-300/60">
            <img
              src="/nemd-logo.png"
              alt="NEMD Alliance Youth Official Logo"
              className="h-12 w-12 rounded-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200/90">
              Northeastern Mindanao District
            </p>
            <p className="text-sm font-semibold text-white">
              Alliance Youth of the Philippines
            </p>
          </div>
        </div>

        {/* Centerpiece: Crisp Uncropped SIDLAK 2026 Banner */}
        <div className="my-8 space-y-5 lg:my-0">
          <div className="overflow-hidden rounded-2xl border border-amber-300/40 bg-[#2b1706] shadow-2xl shadow-black/30">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="aspect-[1024/379] w-full object-cover"
            />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white sm:text-3xl">
              District Youth Convention 2026
            </h2>
            <p className="text-sm leading-relaxed text-amber-100/90">
              Official registration, delegate ID cards, church contribution checklist, and officer cash-flow portal.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-xs font-medium text-amber-100/90">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
              December 27–30, 2026
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-amber-300" />
              Zone 1 · Davao del Norte Gymnasium, Tagum City
            </span>
          </div>
        </div>

        {/* Bottom Public Pre-Reg Link (Desktop) */}
        <div className="hidden items-center justify-between gap-4 border-t border-white/15 pt-5 lg:flex">
          <div>
            <p className="text-xs font-semibold text-white">Registering as a Delegate?</p>
            <p className="text-[11px] text-amber-100/80">
              No staff login required for online pre-registration.
            </p>
          </div>
          <Link
            to="/pre-registration"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200/40 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            Open Pre-Reg Form
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </aside>

      {/* Right Sign-In Panel */}
      <main className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="fi-card p-7 shadow-xl shadow-amber-900/10 sm:p-9">
            <div className="mb-6">
              <span className="inline-flex items-center rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                Admin &amp; Officer Access
              </span>
              <h1 className="mt-2.5 font-display text-2xl font-extrabold tracking-wide text-[#5a3208]">
                Staff Sign In
              </h1>
              <p className="mt-1 text-sm text-stone-500">
                Sign in to manage delegates, pre-registrations, church contributions, and expenses.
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
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    id="username"
                    type="text"
                    required
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your username"
                    className="fi-input py-2.5 pl-10"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="fi-label">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="fi-input py-2.5 pl-10 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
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
                className="fi-btn-primary mt-2 w-full py-2.5 text-sm"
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

          {/* Public Pre-registration CTA (Mobile & Tablet) */}
          <div className="mt-4 rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm lg:hidden">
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
      </main>
    </div>
  );
};
