import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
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
      toast.success('Signed in', 'Welcome back to SIDLAK 2026.');
      navigate(from, { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Invalid username or password.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#faf7f2] px-4 py-12">
      <div className="mx-auto w-full max-w-[380px]">
        {/* Brand Header */}
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src="/nemd-logo.png"
            alt="NEMD Alliance Youth"
            className="h-12 w-12 rounded-full object-contain"
          />
          <h1 className="mt-3 font-display text-xl font-bold tracking-wide text-stone-900">
            SIDLAK 2026
          </h1>
          <p className="mt-0.5 text-xs text-stone-500">
            NEMD District Youth Convention
          </p>
        </div>

        {/* Sign-In Card */}
        <div className="rounded-xl border border-stone-200/90 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-stone-900">Sign in</h2>
          <p className="mt-1 text-xs text-stone-500">
            Enter your officer or administrator credentials.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-xs font-medium text-stone-700">
                Username
              </label>
              <input
                id="username"
                type="text"
                required
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Username"
                className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#7a440b] focus:outline-none focus:ring-1 focus:ring-[#7a440b]"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-stone-700">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 pr-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#7a440b] focus:outline-none focus:ring-1 focus:ring-[#7a440b]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7a440b] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5a3208] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>

        {/* Quiet footer link */}
        <p className="mt-5 text-center text-xs text-stone-500">
          Registering as a delegate?{' '}
          <Link
            to="/pre-registration"
            className="font-medium text-[#7a440b] underline-offset-2 hover:underline"
          >
            Open pre-registration form
          </Link>
        </p>
      </div>
    </div>
  );
};
