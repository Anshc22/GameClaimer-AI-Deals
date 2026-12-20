param(
  [switch]$InteractiveLogin
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$bravePath = "C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"
$extensionDir = Join-Path $projectRoot "extension"
$profileDir = Join-Path $scriptDir "claimer-brave-profile"

if (-not (Test-Path $bravePath)) {
  throw "Brave browser not found at $bravePath"
}

New-Item -ItemType Directory -Force -Path $profileDir | Out-Null

if ($InteractiveLogin) {
  Write-Host "Opening dedicated Brave Auto-Claimer profile for 1-time Steam & GOG login..."
  Write-Host "1. Sign into Steam and GOG in the opened tabs."
  Write-Host "2. Close that Brave window when done."
  & $bravePath `
    "--user-data-dir=$profileDir" `
    "--load-extension=$extensionDir" `
    "--no-first-run" `
    "https://store.steampowered.com/login/" `
    "https://www.gog.com/"
  exit 0
}

# Refresh local monitor feeds first if node is available
Push-Location $projectRoot
try {
  node scripts/check-games.mjs | Out-Null
} catch {
  Write-Warning "Local games check failed (will use existing feed): $_"
} finally {
  Pop-Location
}

# Start local sync server briefly if not already running on port 4179
$syncStartedByScript = $false
$syncProc = $null
$portOpen = $false
try {
  $resp = Invoke-WebRequest -Uri "http://127.0.0.1:4179/api/health" -TimeoutSec 2 -UseBasicParsing
  if ($resp.StatusCode -eq 200) { $portOpen = $true }
} catch {
  $portOpen = $false
}

if (-not $portOpen) {
  $syncProc = Start-Process -FilePath "node" -ArgumentList "server/sync-server.mjs" -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
  $syncStartedByScript = $true
  Start-Sleep -Seconds 2
}

# Launch dedicated Brave claimer profile briefly so the extension's onStartup claim cycle executes
$braveProc = Start-Process -FilePath $bravePath -ArgumentList @(
  "--user-data-dir=$profileDir",
  "--load-extension=$extensionDir",
  "--no-first-run",
  "--no-default-browser-check",
  "--window-position=-32000,-32000",
  "--window-size=400,300",
  "about:blank"
) -PassThru

Start-Sleep -Seconds 45

if ($braveProc -and -not $braveProc.HasExited) {
  try { $braveProc.CloseMainWindow() | Out-Null } catch {}
  Start-Sleep -Seconds 3
  if (-not $braveProc.HasExited) {
    Stop-Process -Id $braveProc.Id -Force -ErrorAction SilentlyContinue
  }
}

if ($syncStartedByScript -and $syncProc -and -not $syncProc.HasExited) {
  Stop-Process -Id $syncProc.Id -Force -ErrorAction SilentlyContinue
}

Write-Host "[run-claimer-task] Auto-claim cycle finished at $(Get-Date -Format 'o')"
