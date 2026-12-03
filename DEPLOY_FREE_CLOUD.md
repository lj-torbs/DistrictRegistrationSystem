# Free Forever Cloud Hosting Guide: Supabase + Render + Vercel ($0/month)

No credit card required, no VPS capacity limits, and persistent PostgreSQL + GCash screenshot storage!
*(Your local Docker Desktop setup with `npm run start:all` continues to work unchanged using SQLite.)*

---

## Step 1: Supabase (Free PostgreSQL Database + GCash Screenshot Storage)

1. Go to [supabase.com](https://supabase.com/) → **Start your project** → sign in with GitHub.
2. Click **New Project**:
   - **Name**: `sidlak-2026`
   - **Database Password**: generate & save a strong password (avoid `@`, `#`, `/` in the password so the URL needs no escaping).
   - **Region**: **Southeast Asia (Singapore)** (`ap-southeast-1`).
   - Click **Create new project** (~1 min).
3. **Get your Database Connection String (`DATABASE_URL`)**:
   - Click the **Connect** button at the top of your Supabase dashboard → **ORMs / Connection String** → select **Session pooler** *(important: Render Free uses IPv4, and Supabase's Session Pooler works over IPv4!)*.
   - Copy the URI — it looks like:
     `postgresql://postgres.<project-ref>:<YOUR_PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`
4. **Create the GCash Receipts Storage Bucket**:
   - Go to **Storage** in the left sidebar → **New bucket**:
     - **Name**: `payment-proofs`
     - **Public bucket**: Toggle **ON**
     - Click **Create bucket**.
5. **Copy Your Supabase API Keys**:
   - Go to **Project Settings → API** (or **API Keys**):
     - Copy **Project URL** (e.g., `https://abcdefghijkl.supabase.co`) → this is `SUPABASE_URL`.
     - Copy **`service_role` secret key** → this is `SUPABASE_SERVICE_ROLE_KEY` *(keep secret — only pasted into Render backend, never frontend!)*.

---

## Step 2: Render (Free FastAPI Backend — Singapore Region)

1. Go to [render.com](https://render.com/) → sign in with GitHub.
2. Click **New + → Blueprint** (uses `render.yaml` automatically!):
   - Connect repo: **`lj-torbs/DistrictRegistrationSystem`**
   - Render will prompt you for 3 environment variables:
     - `DATABASE_URL` → paste your Supabase **Session pooler** URI
     - `SUPABASE_URL` → paste your Supabase Project URL
     - `SUPABASE_SERVICE_ROLE_KEY` → paste your Supabase `service_role` key
     - *(Leave `JWT_SECRET_KEY` auto-generated and `SUPABASE_STORAGE_BUCKET=payment-proofs`.)*
3. Click **Apply** and wait ~2 minutes for the build & startup.
   - On first boot, FastAPI automatically creates all tables in Supabase and seeds **all 4 Zones, 10 Circuits, 143 NEMD Churches, 12 sample delegates, and `admin@nemd.org` / `admin123`**!
4. Copy your live backend URL from the top of Render (e.g., `https://sidlak-2026-backend.onrender.com`) and verify `https://sidlak-2026-backend.onrender.com/api/health` returns `{"status":"ok","database":"connected"}`.

---

## Step 3: Vercel (Free React + TypeScript Frontend)

1. Go to [vercel.com](https://vercel.com/) → sign in with GitHub.
2. Click **Add New… → Project** → Import **`lj-torbs/DistrictRegistrationSystem`**.
3. Configure:
   - **Root Directory**: Click **Edit** → select **`frontend`**
   - **Framework Preset**: `Vite` (auto-detected)
   - **Environment Variables**:
     - Key: `VITE_API_URL`
     - Value: `https://sidlak-2026-backend.onrender.com` *(your Render URL from Step 2, **no trailing slash**)*
4. Click **Deploy** (~45 seconds)!
5. Once live (e.g. `https://sidlak-2026.vercel.app`):
   - **Admin Portal**: `https://sidlak-2026.vercel.app` (`admin@nemd.org` / `admin123`)
   - **Public Pre-Registration Form**: `https://sidlak-2026.vercel.app/pre-registration`
   - *(Optional security hardening)*: Back in Render → **Environment**, change `CORS_ORIGINS` from `*` to your exact Vercel URL (`https://sidlak-2026.vercel.app`).

---

## Bonus Tip: Eliminate Render Free Cold Starts ($0)

Render's free web services sleep after 15 minutes of inactivity (~25s wake-up on the next request). During pre-registration season, you can add a free monitor on [cron-job.org](https://cron-job.org/) or [UptimeRobot](https://uptimerobot.com/) to ping `https://sidlak-2026-backend.onrender.com/api/health` every 10 minutes — keeping your backend warm and instant for delegates!
