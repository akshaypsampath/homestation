# Minimizes or closes the kiosk's Edge window(s). Run by hub-api
# (routes/window.js) for the dashboard's top-right buttons -- a web page can't
# do either to a --kiosk window itself.
#
# Close also stops the HomestationKiosk task; otherwise start-kiosk.ps1 would
# relaunch Edge 3 seconds later. The morning tasks, Fn+F2, or
# `Start-ScheduledTask HomestationKiosk` bring the dashboard back.
param(
    [Parameter(Mandatory = $true)][ValidateSet('minimize', 'close')][string]$Action,
    # Overridable so this can be tried on a throwaway Edge profile.
    [string]$ProfilePath,
    [string]$TaskName = 'HomestationKiosk'
)

$ErrorActionPreference = 'Stop'

if (-not $ProfilePath) {
    . (Join-Path $PSScriptRoot 'kiosk-launch-config.ps1')
    $ProfilePath = $KioskProfile
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class KioskWindows
{
    delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int command);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint message, IntPtr wParam, IntPtr lParam);

    public static IntPtr[] VisibleFor(uint[] processIds)
    {
        var found = new List<IntPtr>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
        {
            uint processId;
            GetWindowThreadProcessId(hWnd, out processId);
            if (IsWindowVisible(hWnd) && Array.IndexOf(processIds, processId) >= 0) found.Add(hWnd);
            return true;
        }, IntPtr.Zero);
        return found.ToArray();
    }
}
'@

# Only the browser process (no --type=) owns windows. Matching on the dedicated
# profile leaves your normal Edge windows alone.
$processIds = [uint32[]]@(
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($ProfilePath) -and $_.CommandLine -notmatch '--type=' } |
        ForEach-Object { $_.ProcessId }
)
$windows = @()
if ($processIds.Count -gt 0) { $windows = @([KioskWindows]::VisibleFor($processIds)) }

if ($Action -eq 'minimize') {
    foreach ($w in $windows) { [KioskWindows]::ShowWindowAsync($w, 6) | Out-Null }  # SW_MINIMIZE
}
else {
    # Look the task up first: loading the ScheduledTasks module takes a moment,
    # and the Stop below has to land inside start-kiosk.ps1's 3s relaunch delay.
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    foreach ($w in $windows) { [KioskWindows]::PostMessage($w, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }  # WM_CLOSE
    if ($task) {
        Start-Sleep -Milliseconds 800
        Stop-ScheduledTask -TaskName $TaskName
    }
}

"windows=$($windows.Count)"
