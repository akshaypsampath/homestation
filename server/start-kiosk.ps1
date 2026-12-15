# Launches the dashboard in Edge kiosk mode. Meant to run as a Task
# Scheduler "At log on" entry (HomestationKiosk), alongside HomestationHubApi
# -- both fire at your login, this one just waits for hub-api's port first.
#
# Per plan.md section 4: dedicated Edge profile (never prompts to restore
# tabs), autoplay allowed (RadioPlayer / alarm sound need this), relaunches
# Edge automatically if it exits/crashes rather than leaving a blank TV.
#
# Stop it cleanly with: Stop-ScheduledTask -TaskName HomestationKiosk
# (or just close/kill the msedge.exe window -- the wrapper will relaunch it
# unless the scheduled task itself is stopped, which kills this wrapper too).
#
# The actual launch command (exe, URL, profile, flags) lives in
# kiosk-launch-config.ps1, a sibling of this file, shared with
# Code\hotkeys\morning.ps1 and Code\hotkeys\tv-hotkeys.ps1 so there is only
# ever one copy to keep in sync. This is the one caller that can resolve it
# via $PSScriptRoot rather than a hardcoded path, since it lives in the same
# folder -- that's more robust here specifically, because it survives the
# whole homestation folder moving as a unit, not just this file alone.

$ErrorActionPreference = 'Continue'
$healthUrl = 'http://127.0.0.1:5174/api/health'  # not browser-facing -- IP form is fine, actually preferable (skips DNS)

$kioskConfigPath = Join-Path $PSScriptRoot 'kiosk-launch-config.ps1'
if (-not (Test-Path $kioskConfigPath)) {
    $msg = "[start-kiosk.ps1] FATAL: shared kiosk launch config not found at expected path: $kioskConfigPath -- the dashboard will NOT be launched."
    try {
        New-Item -ItemType Directory -Path 'C:\ProgramData\homestation\logs' -Force -ErrorAction Stop | Out-Null
        Add-Content -Path 'C:\ProgramData\homestation\logs\kiosk-launch-errors.log' -Value "$(Get-Date -Format o)  $msg"
    } catch { }
    throw $msg
}
. $kioskConfigPath

New-Item -ItemType Directory -Path $KioskProfile -Force | Out-Null

# Wait for hub-api to actually be up (its own task started around the same
# time as this one -- don't assume ordering).
$upBy = (Get-Date).AddSeconds(60)
$up = $false
while ((Get-Date) -lt $upBy) {
    try {
        $r = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $up = $true; break }
    } catch { }
    Start-Sleep -Seconds 2
}
if (-not $up) {
    Write-Host "hub-api never came up after 60s -- launching the kiosk anyway; it'll show a connection error until hub-api starts."
}

# Relaunch on exit (crash, or someone closing it) until this scheduled task
# itself is stopped. A short delay avoids a tight crash-loop if something is
# persistently broken.
while ($true) {
    Start-Process -FilePath $KioskEdgeExe -ArgumentList $KioskEdgeArgsArray -Wait
    Start-Sleep -Seconds 3
}
