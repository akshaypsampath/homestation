# Switches back to HomeStation-Low and restores normal process priority for
# anything high.ps1 lowered. See plan.md section 7.1.
$ErrorActionPreference = 'Stop'
$guids = Get-Content (Join-Path $PSScriptRoot 'scheme-guids.json') | ConvertFrom-Json
powercfg /setactive $guids.low
Write-Host "Switched to HomeStation-Low."

# Cancel high.ps1's safety-net revert timer, if one is pending.
Unregister-ScheduledTask -TaskName 'HomestationRevertToLow' -Confirm:$false -ErrorAction SilentlyContinue
