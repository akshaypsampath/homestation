# Switches to HomeStation-High for video editing/rendering, lowers the
# render app's process priority so Jellyfin/hub-api/the kiosk stay
# responsive, and sets a safety-net timer back to Low. See plan.md 7.1.
param(
    [string]$ProcessName = 'Adobe Premiere Pro',  # matches Get-Process -Name (no .exe)
    [int]$TimeLimitMinutes = 120                   # auto-revert if you forget / it hangs
)
$ErrorActionPreference = 'Stop'
$guids = Get-Content (Join-Path $PSScriptRoot 'scheme-guids.json') | ConvertFrom-Json

powercfg /setactive $guids.high
Write-Host "Switched to HomeStation-High."

$proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue
if ($proc) {
    $proc | ForEach-Object { $_.PriorityClass = 'BelowNormal' }
    Write-Host "Lowered priority of $($proc.Count) '$ProcessName' process(es) to BelowNormal."
} else {
    Write-Host "No running '$ProcessName' process found -- priority not changed (pass -ProcessName if this isn't your editor)."
}

# Safety-net: a one-time Task Scheduler task that reverts to Low after
# $TimeLimitMinutes, in case a render hangs or you forget. Re-running
# high.ps1 replaces the previous timer.
$taskName = 'HomestationRevertToLow'
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSScriptRoot\low.ps1`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes($TimeLimitMinutes)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Description "Safety-net revert to HomeStation-Low, set by high.ps1" | Out-Null
Write-Host "Safety net: will revert to HomeStation-Low at $((Get-Date).AddMinutes($TimeLimitMinutes)) unless you run low.ps1 first."
