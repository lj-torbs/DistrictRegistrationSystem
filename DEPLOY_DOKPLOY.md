# Deploying SIDLAK 2026 to Oracle Cloud Always Free + Dokploy ($0/month)

This repo is pre-configured for **Dokploy** via `docker-compose.dokploy.yml` (ARM64 + AMD64 compatible, persistent SQLite + GCash uploads volumes, automatic HTTPS via Traefik).

---

## Step 1: Create Your Free Oracle Cloud VM

1. Sign up at [cloud.oracle.com](https://cloud.oracle.com/) (**Always Free** tier — requires card verification, $0 billed on Always Free shapes).
2. Go to **Compute → Instances → Create Instance**:
   - **Name**: `sidlak-2026`
   - **Image**: **Canonical Ubuntu 24.04** (or `22.04`)
   - **Shape**: Click **Change Shape → Ampere → `VM.Standard.A1.Flex`**
     - Set **2 OCPUs** and **12 GB RAM** (Always Free allows up to 4 OCPUs / 24 GB RAM total!).
     - *(Tip: If Ampere says "Out of host capacity", try another Availability Domain, or retry off-peak, or use `VM.Standard.E2.1.Micro` temporarily.)*
   - **Boot Volume**: `50 GB`–`100 GB` (Always Free includes 200 GB total).
   - **SSH Keys**: Download the **Private Key** (`.key`) so you can SSH in.
3. Click **Create** and note your instance's **Public IP Address** (e.g., `129.150.x.x`).

---

## Step 2: Open Ports 80, 443, and 3000 (Two Places on Oracle!)

Oracle blocks web ports in **both** the Cloud Firewall **and** Ubuntu's built-in `iptables`. Open both:

### 2A. Oracle Cloud VCN Security List
1. On your Instance page, click the **Subnet** link → click the **Default Security List**.
2. Click **Add Ingress Rules** and add:
   - **Source CIDR**: `0.0.0.0/0`
   - **IP Protocol**: `TCP`
   - **Destination Port Range**: `80,443,3000`
   - **Description**: `HTTP, HTTPS, Dokploy UI`

### 2B. Inside Ubuntu (SSH in first)
From PowerShell on your Windows PC:
```powershell
ssh -i path\to\your-oracle.key ubuntu@YOUR_PUBLIC_IP
```

Run these commands inside the Ubuntu VM to open ports `80`, `443`, `3000` in `iptables`:
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 3000 -j ACCEPT
sudo netfilter-persistent save
```

---

## Step 3: Install Dokploy on the VM

Inside your Ubuntu SSH session, run the official one-line installer:
```bash
curl -sSL https://dokploy.com/install.sh | sh
```
Wait 2–3 minutes until it prints `Dokploy has been installed!`.

Open **`http://YOUR_PUBLIC_IP:3000`** in your browser and create your Dokploy admin login.

---

## Step 4: Push This Repo to GitHub

From `c:\React\DistrictRegistrationSystem` on your PC:
```bash
git add .
git commit -m "feat: SIDLAK 2026 theme, simplified ID cards, custom selects, Dokploy prod compose"
git push -u origin main
```

---

## Step 5: Deploy in Dokploy

1. In Dokploy, click **Projects → Create Project** → name it `SIDLAK-2026`.
2. Click **Create Service → Compose**:
   - **Name**: `registration-app`
   - **Compose Type**: `Docker Compose`
3. In the **General** tab → **Provider → GitHub** (or **Git** URL `https://github.com/lj-torbs/DistrictRegistrationSystem.git`):
   - **Branch**: `main`
   - **Compose Path**: `./docker-compose.dokploy.yml`
4. In the **Environment** tab, add a strong secret:
   ```env
   JWT_SECRET_KEY=replace-with-a-long-random-string-for-sidlak-2026
   ```
5. In the **Domains** tab → click **Add Domain**:
   - **Service Name**: `frontend`
   - **Container Port**: `80`
   - **Host**:
     - If you own a domain (e.g., `sidlak2026.yourdomain.com`), point an `A` record to `YOUR_PUBLIC_IP` and enter it here.
     - **No domain? Use free automatic HTTPS!** Enter `sidlak.YOUR-IP-WITH-DASHES.nip.io` (e.g. `sidlak.129-150-10-20.nip.io`).
   - **HTTPS**: Toggle **ON** → **Certificate**: `Let's Encrypt`
6. Click **Deploy**!
   - First build takes ~2–3 minutes (compiles React + installs Python dependencies).
   - Once green, open **`https://your-domain/`** (Admin) and **`https://your-domain/pre-registration`** (Public delegate link)!

---

## Step 6: Post-Deploy Checklist & Backups

- **Change default admin password** or create your personal staff account at `/register` (and keep `JWT_SECRET_KEY` private).
- **Backup SQLite + GCash screenshots** anytime from SSH:
  ```bash
  # Find volume names
  docker volume ls | grep zoneid

  # Copy SQLite database out of the running backend container safely
  BACKEND_ID=$(docker ps --filter "name=backend" -q | head -n 1)
  docker cp "$BACKEND_ID:/app/data/zoneid.db" ~/backup-zoneid-$(date +%F).db
  ```
- **Security tip**: Once you attach a domain to Dokploy itself (Settings → Server Domain), you can remove port `3000` from Oracle's Security List so only `80` and `443` remain public.
