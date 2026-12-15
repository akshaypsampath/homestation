# Shared Edge kiosk launch config for the homestation dashboard. Dot-sourced
# by three callers that must always launch the IDENTICAL command:
#   - homestation\server\start-kiosk.ps1   (At-logon kiosk task)
#   - Code\hotkeys\morning.ps1             (7am/9am alarm)
#   - Code\hotkeys\tv-hotkeys.ps1          (Fn+F2 shortcut)
#
# Before this file existed, all three carried their own copy of these flags
# and drifted out of sync -- morning.ps1 and the Fn+F2 shortcut both ended up
# opening a stale GitHub Pages build in Chrome while the kiosk itself had
# moved on to the local build in Edge (see plan.md, 2026-09-23). Change the
# launch here, once, and all three pick it up automatically next time they
# run -- there is no other copy of these values to fall out of sync.
#
# Sets: $KioskEdgeExe, $KioskDashboardUrl, $KioskProfile,
#       $KioskEdgeArgsArray  (array form, for Start-Process -ArgumentList),
#       $KioskEdgeArgsString (flattened string form, for tv-hotkeys.ps1's
#                              tab-delimited Launch table, which hands a
#                              single Arguments string to Process.Start).

$KioskEdgeExe = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $KioskEdgeExe)) { $KioskEdgeExe = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }

# NOTE: "localhost", not "127.0.0.1" -- Google OAuth treats them as different
# origins ("Error 400: origin_mismatch") even though they're the same
# machine; localhost:5174 is the authorized origin. hub-api binds to
# 127.0.0.1 (the loopback address itself), so "localhost" reaches the exact
# same listening socket -- no server change needed, just don't use the
# IP-literal form in any browser-facing URL.
$KioskDashboardUrl = 'http://localhost:5174/homestation/'
$KioskProfile = 'C:\ProgramData\homestation\kiosk-profile'

$KioskEdgeArgsArray = @(
    "--kiosk", $KioskDashboardUrl,
    "--edge-kiosk-type=fullscreen",
    "--user-data-dir=$KioskProfile",
    "--autoplay-policy=no-user-gesture-required",
    "--no-first-run",
    "--disable-features=Translate"
)

$KioskEdgeArgsString = "--kiosk `"$KioskDashboardUrl`" --edge-kiosk-type=fullscreen --user-data-dir=`"$KioskProfile`" --autoplay-policy=no-user-gesture-required --no-first-run --disable-features=Translate"
