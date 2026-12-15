# Creates HomeStation-Low and HomeStation-High per plan.md sections 7/7.1.
# No elevation needed -- power scheme create/tune/activate are per-user
# operations. Run again safely; it recreates both schemes from scratch each
# time (cheap) so edits here always take effect.

$ErrorActionPreference = 'Stop'

function New-Scheme($sourceGuid, $name, $desc) {
    $out = powercfg /duplicatescheme $sourceGuid
    $guid = ($out | Select-String -Pattern '([0-9a-f-]{36})').Matches[0].Value
    powercfg /changename $guid $name $desc | Out-Null
    return $guid
}

# Remove any previous HomeStation-Low/High before recreating, so re-running
# this script doesn't accumulate duplicates.
powercfg /list | Select-String 'HomeStation-(Low|High)' | ForEach-Object {
    if ($_ -match '([0-9a-f-]{36})') {
        $existingGuid = $Matches[1]
        $active = (powercfg /getactivescheme) -match $existingGuid
        if ($active) { powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e } # fall back to Balanced first
        powercfg /delete $existingGuid 2>$null
    }
}

$BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e'
$HIGH_PERF = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
$EPP_GUID = '36687f9e-e3a5-4dbf-b1dc-15eb381c6863'
$USB_SUSPEND_GUID = '48e6b7a6-50f5-4782-a5d4-53bb8f07e226'

# ---- HomeStation-Low: the always-on hub default (plan.md section 7) ----
$low = New-Scheme $BALANCED 'HomeStation-Low' 'Always-on hub: dashboard, Jellyfin, bulbs. Never sleeps.'
powercfg /setacvalueindex $low SUB_SLEEP STANDBYIDLE 0
powercfg /setacvalueindex $low SUB_SLEEP HIBERNATEIDLE 0
powercfg /setacvalueindex $low SUB_VIDEO VIDEOIDLE 0
powercfg /setacvalueindex $low SUB_PROCESSOR PROCTHROTTLEMIN 5
powercfg /setacvalueindex $low SUB_PROCESSOR PROCTHROTTLEMAX 100
powercfg /setacvalueindex $low SUB_PROCESSOR $EPP_GUID 60
powercfg /setacvalueindex $low SUB_PCIEXPRESS ASPM 2
powercfg /setacvalueindex $low 2a737441-1930-4402-8d77-b2bebba308a3 $USB_SUSPEND_GUID 0
# DC (battery) values left alone -- this is a desktop, always on AC.

# ---- HomeStation-High: video editing / rendering (plan.md section 7.1) ----
$high = New-Scheme $HIGH_PERF 'HomeStation-High' 'Video editing/rendering: full turbo, HDD/sleep/display never idle.'
powercfg /setacvalueindex $high SUB_PROCESSOR PROCTHROTTLEMIN 100
powercfg /setacvalueindex $high SUB_PROCESSOR PROCTHROTTLEMAX 100
powercfg /setacvalueindex $high SUB_PROCESSOR $EPP_GUID 0
powercfg /setacvalueindex $high SUB_PCIEXPRESS ASPM 0
powercfg /setacvalueindex $high 2a737441-1930-4402-8d77-b2bebba308a3 $USB_SUSPEND_GUID 0
powercfg /setacvalueindex $high SUB_DISK DISKIDLE 0
powercfg /setacvalueindex $high SUB_VIDEO VIDEOIDLE 0
powercfg /setacvalueindex $high SUB_SLEEP STANDBYIDLE 0
powercfg /setacvalueindex $high SUB_SLEEP HIBERNATEIDLE 0

Write-Host "HomeStation-Low:  $low"
Write-Host "HomeStation-High: $high"

powercfg /setactive $low
Write-Host "Activated HomeStation-Low."
(powercfg /getactivescheme)

# Save the GUIDs where low.ps1/high.ps1 (still to build) can find them without re-parsing `powercfg /list`.
@{ low = $low; high = $high } | ConvertTo-Json | Set-Content -Path (Join-Path $PSScriptRoot 'scheme-guids.json')
