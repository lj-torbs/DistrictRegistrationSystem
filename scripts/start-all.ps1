param(
    [switch]$Rebuild,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host ""
Write-Host "=====================================================" -ForegroundColor DarkYellow
Write-Host "  NEMD District Registration System (ZoneID v2)" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor DarkYellow
Write-Host ""

function Test-DockerReady {
    try {
        $null = docker info 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

# 1. Ensure Docker Desktop engine is running
if (-not (Test-DockerReady)) {
    $dockerDesktop = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    if (Test-Path $dockerDesktop) {
        $running = Get-Process "Docker Desktop" -ErrorAction SilentlyContinue
        if (-not $running) {
            Write-Host "[1/3] Starting Docker Desktop..." -ForegroundColor Cyan
            Start-Process $dockerDesktop
        } else {
            Write-Host "[1/3] Docker Desktop is starting up..." -ForegroundColor Cyan
        }

        $maxWaitSeconds = 120
        $elapsed = 0
        while (-not (Test-DockerReady)) {
            if ($elapsed -ge $maxWaitSeconds) {
                Write-Host ""
                Write-Host "ERROR: Docker Engine did not become ready within $maxWaitSeconds seconds." -ForegroundColor Red
                Write-Host "Please open Docker Desktop manually and run 'npm run start:all' again." -ForegroundColor Yellow
                exit 1
            }
            Write-Host -NoNewline "."
            Start-Sleep -Seconds 3
            $elapsed += 3
        }
        Write-Host ""
        Write-Host "[1/3] Docker Engine is ready!" -ForegroundColor Green
    } else {
        Write-Host "ERROR: Docker Engine is not running and Docker Desktop was not found at:" -ForegroundColor Red
        Write-Host "       $dockerDesktop" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "[1/3] Docker Engine is already running." -ForegroundColor Green
}

# 2. Start (or rebuild + start) Docker Compose stack
if ($Rebuild) {
    Write-Host "[2/3] Building and starting containers..." -ForegroundColor Cyan
    docker compose up -d --build
} else {
    Write-Host "[2/3] Starting containers..." -ForegroundColor Cyan
    docker compose up -d
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: 'docker compose up' failed." -ForegroundColor Red
    exit $LASTEXITCODE
}

# 3. Wait until the web app + API proxy respond healthy
Write-Host "[3/3] Waiting for app & API health check (http://localhost:3000/api/health)..." -ForegroundColor Cyan
$healthReady = $false
for ($i = 0; $i -lt 30; $i++) {
    try {
        $resp = Invoke-WebRequest -Uri "http://localhost:3000/api/health" -UseBasicParsing -TimeoutSec 3
        if ($resp.StatusCode -eq 200) {
            $healthReady = $true
            break
        }
    } catch {
        # Keep polling until ready
    }
    Write-Host -NoNewline "."
    Start-Sleep -Seconds 2
}
Write-Host ""

if (-not $healthReady) {
    Write-Host "WARNING: Containers started, but health check timed out. Check logs with 'npm run logs:all'." -ForegroundColor Yellow
} else {
    Write-Host "[3/3] System is live and healthy!" -ForegroundColor Green
}

Write-Host ""
Write-Host "-----------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Admin Portal:        http://localhost:3000" -ForegroundColor White
Write-Host "  Public Pre-Reg:      http://localhost:3000/pre-registration" -ForegroundColor White
Write-Host "  FastAPI Docs:        http://localhost:8000/docs" -ForegroundColor White
Write-Host "  Default Admin Login: admin@nemd.org / admin123" -ForegroundColor Yellow
Write-Host "-----------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Stop containers:     npm run stop:all" -ForegroundColor DarkGray
Write-Host "  Rebuild & start:     npm run start:rebuild" -ForegroundColor DarkGray
Write-Host "  View live logs:      npm run logs:all" -ForegroundColor DarkGray
Write-Host ""

if (-not $NoBrowser -and $healthReady) {
    Write-Host "Opening http://localhost:3000 in your browser..." -ForegroundColor Cyan
    Start-Process "http://localhost:3000"
}
