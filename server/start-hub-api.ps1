# Launches hub-api. Meant to run as a Task Scheduler "At log on" entry under
# this Windows user's OWN account -- not as SYSTEM/LocalSystem. See plan.md
# section 6 and README.md "Lights" for why: KASA_USERNAME/KASA_PASSWORD are
# persistent per-user env vars (HKCU), and LocalSystem's HKCU is a different,
# empty hive. Running at logon as the real user means those vars are already
# present in the environment -- nothing to inject here.
#
# hub-api's own token (HUB_API_TOKEN) and any other non-Kasa config comes
# from C:\ProgramData\homestation\.env, loaded by index.js via dotenv.

$ErrorActionPreference = 'Stop'
$repoRoot = "C:\Users\Akshay\Dropbox\PC\Documents\Code\homestation"
$logDir = "C:\ProgramData\homestation\logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

# Build the dashboard if it hasn't been built yet, or is older than source.
$distIndex = Join-Path $repoRoot "dist\index.html"
if (-not (Test-Path $distIndex)) {
    Push-Location $repoRoot
    npm run build
    Pop-Location
}

Push-Location (Join-Path $repoRoot "server")
try {
    # Load C:\ProgramData\homestation\.env into this process's environment
    # (index.js's own dotenv only looks next to server/index.js by default).
    $envFile = "C:\ProgramData\homestation\.env"
    if (Test-Path $envFile) {
        Get-Content $envFile | ForEach-Object {
            if ($_ -match '^\s*([^#=]+)=(.*)$') {
                [Environment]::SetEnvironmentVariable($Matches[1].Trim(), $Matches[2].Trim(), 'Process')
            }
        }
    }
    # Keep hub-api running: if node exits for any reason, log when and with
    # what code, then start it again. Restarts come 5s apart, slowing to 60s
    # if it keeps dying within a minute of starting (e.g. the port is taken).
    # Stop-ScheduledTask HomestationHubApi still stops it for good: it ends
    # this script along with node.
    $log = Join-Path $logDir "hub-api.log"
    $quickExits = 0
    while ($true) {
        $started = Get-Date
        try {
            # Under 'Stop', Windows PowerShell turns node's first stderr line
            # (any console.error) into a terminating error, which killed
            # hub-api and lost the message. 'Continue' just logs the line.
            $ErrorActionPreference = 'Continue'
            node index.js 2>&1 | ForEach-Object { "$_" } | Out-File -FilePath $log -Append -Encoding Unicode
            $code = $LASTEXITCODE
            $ErrorActionPreference = 'Stop'
        }
        catch {
            # e.g. the log couldn't be written: still restart rather than stop.
            $code = "error: $($_.Exception.Message)"
        }
        $ranSeconds = [int]((Get-Date) - $started).TotalSeconds
        if ($ranSeconds -lt 60) { $quickExits++ } else { $quickExits = 0 }
        $wait = if ($quickExits -ge 3) { 60 } else { 5 }
        try {
            "[start-hub-api] $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') hub-api exited (code $code) after ${ranSeconds}s; restarting in ${wait}s" *>> $log
        }
        catch {}
        Start-Sleep -Seconds $wait
    }
}
finally {
    Pop-Location
}
