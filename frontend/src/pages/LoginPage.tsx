import React, { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError } from "../api/client";

const FADE = "linear-gradient(to bottom, #000 62%, transparent 100%)";

const step = (i: number) => ({ "--i": i }) as React.CSSProperties;

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname || "/dashboard";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      toast.success("Signed in", "Welcome back to SIDLAK 2026.");
      navigate(from, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Invalid username or password.",
      );
      setAttempt((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const field =
    "block w-full rounded-lg border border-transparent bg-white px-3.5 py-3 text-[15px] text-stone-900 shadow-sm placeholder:text-stone-500 transition focus:border-[#f5c542] focus:outline-none focus:ring-4 focus:ring-[#f5c542]/40";

  return (
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10"
      style={{
        background:
          "radial-gradient(ellipse 70% 60% at 88% 0%, rgba(251,180,50,0.62), transparent 62%), radial-gradient(ellipse 60% 55% at 0% 100%, rgba(229,140,28,0.5), transparent 60%), linear-gradient(160deg, #35200a 0%, #7a440b 48%, #b8720f 100%)",
      }}
    >
      {/* Sunburst rays fanning from the top right: soft light for the glass to pick up */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "repeating-conic-gradient(from 200deg at 92% -8%, rgba(255,214,120,0.2) 0deg 2.2deg, transparent 2.2deg 8deg)",
          maskImage:
            "radial-gradient(ellipse 90% 85% at 92% 0%, #000 0%, transparent 75%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 90% 85% at 92% 0%, #000 0%, transparent 75%)",
        }}
      />

      <main
        style={step(0)}
        className="login-rise relative w-full max-w-[26rem] overflow-hidden rounded-3xl border border-white/30 bg-[#2b1706]/45 shadow-[0_30px_80px_-30px_rgba(20,10,0,0.7)] backdrop-blur-xl"
      >
        <h1 className="sr-only">SIDLAK 2026 staff sign in</h1>
        <div className="relative">
          <img
            src="/sidlak-2026-banner.jpg"
            alt="SIDLAK 2026: Radiating Christ's Light in Every Season"
            className="block w-full"
            style={{ maskImage: FADE, WebkitMaskImage: FADE }}
          />
          <img
            src="/nemd-logo.png"
            alt="NEMD Alliance Youth"
            className="absolute -bottom-7 left-1/2 h-14 w-14 -translate-x-1/2 rounded-full object-contain ring-2 ring-white/50"
          />
        </div>

        <div className="px-7 pb-7 pt-10 sm:px-8 sm:pb-8">
          <div style={step(1)} className="login-rise">
            <h2 className="text-lg font-semibold text-white">Staff sign in</h2>
            <p className="mt-0.5 text-sm text-amber-100/90">
              Enter your officer or administrator credentials.
            </p>
          </div>

          {error && (
            <div
              key={attempt}
              role="alert"
              className="login-shake mt-4 rounded-lg bg-rose-950/70 px-3.5 py-2.5 text-sm font-medium text-rose-100 ring-1 ring-rose-300/50"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div style={step(2)} className="login-rise">
              <label
                htmlFor="username"
                className="mb-1.5 block text-sm font-medium text-white"
              >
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
                placeholder="Your username"
                className={field}
              />
            </div>

            <div style={step(3)} className="login-rise">
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-white"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                  className={`${field} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div style={step(4)} className="login-rise">
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f5c542] px-4 py-3 text-[15px] font-bold text-[#3a2008] shadow-[0_10px_24px_-10px_rgba(245,197,66,0.9)] transition hover:bg-[#fbd35e] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 active:scale-[0.985] disabled:opacity-70"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in
                  </>
                ) : (
                  "Sign in"
                )}
              </button>
            </div>
          </form>

          <div style={step(5)} className="login-rise mt-6">
            <p className="flex items-center gap-3 text-xs text-amber-100">
              <span className="h-px flex-1 bg-white/25" />
              Registering as a delegate?
              <span className="h-px flex-1 bg-white/25" />
            </p>
            <Link
              to="/pre-registration"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/35 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
            >
              Open the pre-registration form
              <ArrowRight className="h-4 w-4" />
            </Link>
            <p className="mt-4 text-center text-xs text-amber-100/90">
              Staff accounts are provisioned by system administrators.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
