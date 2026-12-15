# Registers Jellyfin as a Windows service using the nssm.exe bundled with the
# installer. Must be run elevated (this script self-checks and will just fail
# with a clear message if it isn't).
#
# Data directory: jellyfin.exe was run manually once without --datadir, so it
# defaulted to C:\Users\Akshay\AppData\Local\jellyfin (config, cache,
# metadata, log, plugins, root) and that's where the admin account, the
# "My Videos and Photos" library, and the Quick Sync transcoding settings
# were created. A Windows service runs as LocalSystem by default, which
# can't reach into a user's AppData profile (confirmed: nssm logged
# "CreateFile() failed ... The system cannot find the path specified" for
# every file under that folder). So: migrate that data to
# C:\ProgramData\Jellyfin\Server, the conventional, service-accessible
# location, then point the service there instead of the user profile path.

$ErrorActionPreference = 'Stop'
$log = "$env:TEMP\jellyfin-service-install.log"
Start-Transcript -Path $log -Force | Out-Null

try {
    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $isAdmin) {
        throw "Not running elevated."
    }

    $nssm = "C:\Program Files\Jellyfin\Server\nssm.exe"
    $jellyfinExe = "C:\Program Files\Jellyfin\Server\jellyfin.exe"
    $oldDataDir = "C:\Users\Akshay\AppData\Local\jellyfin"
    $dataDir = "C:\ProgramData\Jellyfin\Server"
    $serviceName = "JellyfinServer"

    if (-not (Test-Path $nssm)) { throw "nssm.exe not found at $nssm" }
    if (-not (Test-Path $jellyfinExe)) { throw "jellyfin.exe not found at $jellyfinExe" }

    if (-not (Test-Path $dataDir)) {
        Write-Host "Migrating data from $oldDataDir to $dataDir ..."
        New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
        foreach ($sub in 'config', 'data', 'metadata', 'plugins', 'root', 'cache') {
            $src = Join-Path $oldDataDir $sub
            if (Test-Path $src) {
                Copy-Item -Path $src -Destination (Join-Path $dataDir $sub) -Recurse -Force
            }
        }
        New-Item -ItemType Directory -Path (Join-Path $dataDir 'log') -Force | Out-Null
        Write-Host "Migration complete."
    } else {
        Write-Host "$dataDir already exists, not re-migrating."
    }

    $existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($existing) {
        Write-Host "Service $serviceName already exists (status: $($existing.Status)). Removing it first so this is a clean re-install."
        & $nssm stop $serviceName
        & $nssm remove $serviceName confirm
    }

    & $nssm install $serviceName $jellyfinExe
    & $nssm set $serviceName AppParameters "--datadir `"$dataDir`""
    & $nssm set $serviceName AppDirectory "C:\Program Files\Jellyfin\Server"
    & $nssm set $serviceName DisplayName "Jellyfin Server"
    & $nssm set $serviceName Description "Jellyfin media server (homestation) - see plan.md"
    & $nssm set $serviceName Start SERVICE_AUTO_START
    & $nssm set $serviceName AppStdout "$dataDir\log\service-stdout.log"
    & $nssm set $serviceName AppStderr "$dataDir\log\service-stderr.log"
    & $nssm set $serviceName AppRotateFiles 1

    Set-Service -Name $serviceName -StartupType Automatic
    Start-Service -Name $serviceName

    Start-Sleep -Seconds 5
    $svc = Get-Service -Name $serviceName
    Write-Host "Service status: $($svc.Status) / StartType: $($svc.StartType)"

    $listening = $false
    for ($i = 0; $i -lt 10; $i++) {
        if (Get-NetTCPConnection -LocalPort 8096 -State Listen -ErrorAction SilentlyContinue) { $listening = $true; break }
        Start-Sleep -Seconds 1
    }
    Write-Host "Listening on 8096: $listening"
}
finally {
    Stop-Transcript | Out-Null
}
