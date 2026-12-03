import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../api/client';

export const RegisterPage: React.FC = () => {
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await register(name.trim(), email.trim(), password);
      toast.success('Account created!', 'Welcome to SIDLAK 2026 Admin.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to create account.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden px-4 py-10 sm:px-6 lg:px-8">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_60%_at_85%_5%,rgba(253,224,71,0.34),transparent_65%),radial-gradient(ellipse_60%_50%_at_10%_95%,rgba(196,120,18,0.18),transparent_65%)]" />

      <div className="mx-auto w-full max-w-md">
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
            <div className="relative -mt-9 mb-3 flex justify-center">
              <div className="rounded-full bg-white p-1 shadow-md ring-1 ring-amber-200/80">
                <img
                  src="/nemd-logo.png"
                  alt="NEMD Alliance Youth Official Logo"
                  className="h-16 w-16 rounded-full object-contain"
                />
              </div>
            </div>

            <div className="mb-5 text-center">
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-800/75">
                NEMD Alliance Youth
              </p>
              <h1 className="mt-0.5 font-display text-xl font-extrabold tracking-wide text-[#5a3208]">
                Create Staff Account
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                SIDLAK 2026 • District Registration Staff Access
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
                <label htmlFor="name" className="fi-label">
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="fi-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="email" className="fi-label">
                  Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="email"
                    type="text"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Choose a username"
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
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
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

              <div>
                <label htmlFor="confirmPassword" className="fi-label">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="fi-input pl-9"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fi-btn-primary mt-2 w-full py-2.5"
              >
                {submitting ? 'Creating account...' : 'Create Account'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-stone-500">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-semibold text-amber-700 hover:text-amber-800"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
