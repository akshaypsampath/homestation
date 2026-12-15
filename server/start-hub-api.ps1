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
    node index.js *>> (Join-Path $logDir "hub-api.log")
}
finally {
    Pop-Location
}
