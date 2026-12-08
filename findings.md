# SIDLAK 2026 — Security Review Findings

Scope: whole repository (`backend/`, `frontend/`, deploy config). Method: manual code review of auth, all routers, uploads, PDF/Excel generation, config and deploy files.

Status legend: **Fixed** = changed in this review and covered by tests/build. **Action required** = needs a change on Render/Vercel/Supabase that cannot be made from the repo.

## Summary

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | Critical | `POST /api/auth/register` was unauthenticated: anyone could create an officer account and read/modify all delegates, finances and vouchers | Fixed |
| 2 | High | Admin username/password hardcoded in `seed.py` (and in `handoff.md`) and re-created on every startup | Fixed in code; **Action required: rotate the production password** |
| 3 | High | JWT signing key silently fell back to a publicly known default | Fixed (startup now refuses it on non-SQLite DBs) |
| 4 | Medium | No brute-force protection on `/api/auth/login` | Fixed |
| 5 | Medium | Excel export formula injection (public pre-reg names flow into the officer's `.xlsx`) | Fixed |
| 6 | Medium | Proof-of-payment upload trusted the file extension only and buffered the whole body before checking size | Fixed |
| 7 | Low | Weak password policy (min 6) | Fixed (min 10) |
| 8 | Low | No security response headers (API, nginx, Vercel) | Fixed |
| 9 | Low | Unbounded free-text fields on the public pre-registration form | Fixed (length caps) |
| 10 | Low | Upstream error text echoed to public callers on storage failure | Fixed |
| 11 | Low | `CORS_ORIGINS="*"` in `render.yaml` | Fixed in blueprint; **Action required: update the env var on Render** |
| 12 | Info | JWT kept in `localStorage` | Accepted risk, see below |
| 13 | Info | Public, unauthenticated pre-registration endpoint has no rate limit / CAPTCHA | Open, see below |

## Details

### 1. Open officer registration (Critical) — Fixed
`backend/app/routers/auth.py` `register()` had no `get_current_user` dependency, and the frontend exposed `/register` publicly. Anyone could POST a new account, receive a token and access every authenticated endpoint (delegate PII, church contributions, expense vouchers, settings).
**Fix:** `register` now requires a signed-in officer. The frontend `/register` route moved under `ProtectedRoute`, the public "Create account" link was removed from the login page, and creating an officer no longer swaps the current session. Tests: `test_register_requires_authentication_and_strong_password`.

### 2. Hardcoded admin credentials (High) — Fixed in code
`DEFAULT_USERS` in `backend/app/seed.py` contained a fixed username and password, and the seed re-created the account on every start. The same password sits in `handoff.md`.
**Fix:** the default account is only seeded for local SQLite development. Elsewhere the bootstrap officer comes from the `ADMIN_USERNAME` / `ADMIN_PASSWORD` environment variables (added to `render.yaml`); with neither set, nothing is created.
**Action required:** the existing production password is in git history and in `handoff.md`. Change it (create a new officer, sign in with it, then remove the old account), and remove the credentials from `handoff.md` before sharing it further. Git history cannot be cleaned by this change.

### 3. Known default JWT secret (High) — Fixed
`backend/app/config.py` fell back to a hardcoded signing key. If `JWT_SECRET_KEY` were ever missing, anyone could forge tokens. `render.yaml` does generate the value, so production is probably fine, but the failure mode was silent.
**Fix:** startup raises if the default key is in use with a non-SQLite database.

### 4. Login brute force (Medium) — Fixed
Added an in-memory throttle: 5 failures per 15 minutes per username and per client IP (`X-Forwarded-For` aware), returning 429. Limitation: state is per process and resets on restart/redeploy; with several instances it would need a shared store. Test: `test_login_is_throttled_after_repeated_failures`.

### 5. Excel formula injection (Medium) — Fixed
Names and notes submitted through the public form are written into `delegates.xlsx`. A value starting with `=` could be evaluated by Excel. `excel_export.py` now forces such cells to plain text.

### 6. Upload validation (Medium) — Fixed
`_save_proof_upload` now reads in 1 MB chunks and aborts as soon as the limit is exceeded, and checks the file's leading bytes against the declared type (JPEG, PNG, GIF, WebP, PDF). Test: `test_public_upload_rejects_mismatched_content_and_responses_have_security_headers`.

### 7–10. Hardening — Fixed
- Password minimum raised to 10 characters (backend schema and register page).
- `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` added in the FastAPI middleware, `nginx.conf` and `vercel.json`; API responses are `Cache-Control: no-store`.
- Max lengths on all public pre-registration text fields.
- Supabase failure no longer returns the raw exception text.

### 11. CORS (Low) — Action required
`render.yaml` now sets `CORS_ORIGINS` to `https://sidlak-2026.vercel.app`. Because the API uses Bearer tokens rather than cookies, `*` is not directly exploitable, but the value set in the Render dashboard must be updated by hand for this to take effect.

## Accepted / open items
- **JWT in `localStorage`:** any XSS would expose it. No `dangerouslySetInnerHTML` or `innerHTML` use was found in `frontend/src`, and React escapes output, so the risk is low. Moving to HttpOnly cookies would need CSRF handling and is a larger change.
- **Public pre-registration spam:** no rate limit or CAPTCHA. Consider a reverse-proxy rate limit or Cloudflare Turnstile before the convention.
- **Payment proofs are in a public Supabase bucket** with unguessable UUID filenames. Anyone with the URL can view a proof. Making the bucket private and serving signed URLs would close this.
- **Local `/uploads`** is served statically with only whitelisted extensions; acceptable for local Docker.
- **Passwords** use bcrypt (12 rounds); SQL access goes through SQLAlchemy ORM (no raw string SQL found); PDF text is XML-escaped before `Paragraph`.
- Dependencies were not scanned (`pip-audit` / `npm audit` not run).

## Verification
- `python -m unittest discover -s tests`: 10/10 pass (7 existing, 3 new).
- `npm.cmd run build`: exits 0.
- Not verified: behaviour on the live Render/Vercel deployment, since nothing has been deployed yet.
