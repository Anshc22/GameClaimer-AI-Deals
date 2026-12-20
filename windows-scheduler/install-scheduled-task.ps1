$ErrorActionPreference = "Stop"

$taskName = "LootAndAIDeals-AutoClaimer"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$runnerScript = Join-Path $scriptDir "run-claimer-task.ps1"

$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runnerScript`""

$trigger = New-ScheduledTaskTrigger `
  -Once `
  -At (Get-Date).AddMinutes(2) `
  -RepetitionInterval (New-TimeSpan -Hours 4) `
  -RepetitionDuration (New-TimeSpan -Days 3650)

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description "Runs Steam & GOG auto-claim check every 4 hours via dedicated Brave profile" `
  -Force | Out-Null

Write-Host "Installed scheduled task '$taskName' (runs every 4 hours)."
Write-Host "Next step (one-time): run '.\windows-scheduler\run-claimer-task.ps1 -InteractiveLogin' to sign into Steam & GOG."
