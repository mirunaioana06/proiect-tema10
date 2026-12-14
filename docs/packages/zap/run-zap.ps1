# Rulează scanarea ZAP (Automation Framework) pe instanța LOCALĂ proprie.
# Folosire, din folderul proiectului, cu serverul pornit în producție:
#   powershell -ExecutionPolicy Bypass -File docs\packages\zap\run-zap.ps1 -Target http://localhost:3100 -ReportFile zap-inainte
param(
  [string]$Target = 'http://localhost:3000',
  [Parameter(Mandatory = $true)][string]$ReportFile,
  [string]$ZapDir = 'C:\Program Files\ZAP\Zed Attack Proxy'
)
$ErrorActionPreference = 'Stop'

# Siguranță: scanăm doar localhost.
if ($Target -notmatch '^http://(localhost|127\.0\.0\.1):\d+$') { throw "Ținta trebuie să fie http://localhost:<port>, nu $Target" }
Invoke-RestMethod "$Target/api/health" | Out-Null  # serverul proiectului trebuie să răspundă

$password = if ($env:SEED_PASSWORD) { $env:SEED_PASSWORD } else { 'Demo-Local-2026!' }
$reportDir = (Resolve-Path $PSScriptRoot).Path -replace '\\', '/'
$plan = (Get-Content "$PSScriptRoot\zap-plan.yaml" -Raw -Encoding UTF8).
  Replace('__TARGET__', $Target).Replace('__PASSWORD__', $password).
  Replace('__REPORT_DIR__', $reportDir).Replace('__REPORT_FILE__', $ReportFile)

# Planul concret (cu parola demo) stă doar în %TEMP%, nu în depozit.
$work = Join-Path $env:TEMP 'zap-tema10'
New-Item -ItemType Directory -Force $work | Out-Null
$planFile = Join-Path $work 'plan.yaml'
[IO.File]::WriteAllText($planFile, $plan, (New-Object Text.UTF8Encoding $false))

$jar = Get-ChildItem $ZapDir -Filter 'zap-*.jar' | Select-Object -First 1
Push-Location $ZapDir
try {
  & java -Xmx2g -jar $jar.FullName -cmd -port 8095 -dir (Join-Path $work 'home') -autorun $planFile
  $code = $LASTEXITCODE
} finally { Pop-Location; Remove-Item $planFile -Force }
Write-Host "ZAP a terminat cu codul $code (0 = fără erori, 2 = avertismente în plan)."
