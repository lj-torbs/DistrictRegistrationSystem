import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../api/client';

const step = (i: number) => ({ '--i': i }) as React.CSSProperties;

const FADE = 'linear-gradient(to bottom, transparent, #000 14%, #000 86%, transparent)';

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
    <div className="min-h-screen lg:grid lg:grid-cols-[1.15fr_1fr]">
      {/* Artwork: the banner, with a blurred copy of itself drifting behind to fill any shape */}
      <aside className="relative flex min-h-[15rem] items-center justify-center overflow-hidden bg-[#2b1706] sm:min-h-[19rem] lg:min-h-screen">
        <img
          src="/sidlak-2026-banner.jpg"
          alt=""
          aria-hidden
          className="login-drift absolute inset-0 h-full w-full object-cover opacity-90 blur-2xl"
        />
        <div className="login-hero relative w-full">
          <img
            src="/sidlak-2026-banner.jpg"
            alt="SIDLAK 2026: Radiating Christ's Light in Every Season"
            className="block w-full"
            style={{ maskImage: FADE, WebkitMaskImage: FADE }}
          />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="login-sheen absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/30 to-transparent mix-blend-soft-light" />
          </div>
        </div>
      </aside>

      {/* Form */}
      <main className="relative -mt-6 flex flex-col justify-center rounded-t-3xl bg-[#fffaf0] px-6 pb-10 pt-9 sm:px-12 lg:mt-0 lg:min-h-screen lg:rounded-none lg:bg-transparent lg:px-16 lg:py-12">
        <div className="mx-auto w-full max-w-sm">
          <img
            src="/nemd-logo.png"
            alt="NEMD Alliance Youth"
            style={step(0)}
            className="login-rise h-14 w-14 rounded-full object-contain"
          />

          <div style={step(1)} className="login-rise mt-5">
            <h1 className="font-display text-3xl font-extrabold leading-tight text-[#5a3208] text-balance">
              Staff Registration Portal
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-stone-600">
              Sign in to manage delegates, pre-registrations and the church checklist.
            </p>
          </div>

          {error && (
            <div
              key={attempt}
              role="alert"
              className="login-shake mt-6 flex items-start gap-2.5 rounded-lg bg-rose-50 px-3.5 py-3 text-sm text-rose-800 ring-1 ring-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div style={step(2)} className="login-rise">
              <label htmlFor="username" className="fi-label">
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-stone-400" />
                <input
                  id="username"
                  type="text"
                  required
                  autoComplete="username"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your username"
                  className="fi-input py-3 pl-10"
                />
              </div>
            </div>

            <div style={step(3)} className="login-rise">
              <label htmlFor="password" className="fi-label">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-stone-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="fi-input py-3 pl-10 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-2 rounded-md p-1.5 text-stone-400 transition hover:bg-amber-100/70 hover:text-stone-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div style={step(4)} className="login-rise">
              <button
                type="submit"
                disabled={submitting}
                className="fi-btn-primary w-full py-3 text-base transition-transform active:scale-[0.985]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
              <p className="mt-3 text-xs text-stone-500">
                Staff accounts are provisioned by system administrators.
              </p>
            </div>
          </form>

          <p
            style={step(5)}
            className="login-rise mt-10 border-t border-amber-200/70 pt-5 text-sm text-stone-600"
          >
            Registering as a delegate? No login is needed.{' '}
            <Link
              to="/pre-registration"
              className="inline-flex items-center gap-1 font-semibold text-[#7a440b] underline-offset-4 hover:underline"
            >
              Open the pre-registration form
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};
