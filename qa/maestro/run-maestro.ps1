param(
  [Parameter(Mandatory = $true)]
  [string[]]$FlowPaths,

  [string]$RunName = "phase11-qa",

  [string]$DeviceId = "",

  [ValidateSet("JUNIT", "HTML", "HTML-DETAILED", "NOOP")]
  [string]$ReportFormat = "HTML-DETAILED",

  [string]$ResultsRoot = "",

  [string]$MaestroHome = "",

  [string]$JavaHome = "",

  [string]$AndroidHome = "",

  [switch]$NoReinstallDriver,

  [switch]$SkipLaunch
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$workspaceParent = Split-Path -Parent $repoRoot

function Resolve-ToolHome {
  param(
    [string]$ExplicitPath,
    [string]$EnvValue,
    [string]$RelativeMarker,
    [string[]]$Fallbacks
  )
  $candidates = @()
  if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) { $candidates += $ExplicitPath }
  if (-not [string]::IsNullOrWhiteSpace($EnvValue)) { $candidates += $EnvValue }
  $candidates += $Fallbacks
  foreach ($cand in $candidates) {
    if (-not [string]::IsNullOrWhiteSpace($cand) -and (Test-Path (Join-Path $cand $RelativeMarker))) {
      return (Resolve-Path $cand).Path
    }
  }
  return ""
}

# 1. Session-only environment configuration (never persisted to Windows env vars)
$maestroCmd = Get-Command maestro.bat -ErrorAction SilentlyContinue
if (-not $maestroCmd) { $maestroCmd = Get-Command maestro -ErrorAction SilentlyContinue }
$maestroFromPath = if ($maestroCmd) { Split-Path -Parent (Split-Path -Parent $maestroCmd.Source) } else { "" }
$maestroHomeResolved = Resolve-ToolHome `
  -ExplicitPath $MaestroHome `
  -EnvValue $env:MAESTRO_HOME `
  -RelativeMarker "bin\maestro.bat" `
  -Fallbacks @(
    $maestroFromPath,
    (Join-Path $env:USERPROFILE ".maestro"),
    (Join-Path $workspaceParent "Tools\Maestro")
  )

$adoptiumJdk21 = Get-ChildItem (Join-Path $env:ProgramFiles "Eclipse Adoptium\jdk-21*") -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
$javaCmd = Get-Command java.exe -ErrorAction SilentlyContinue
$javaFromPath = if ($javaCmd) { Split-Path -Parent (Split-Path -Parent $javaCmd.Source) } else { "" }
$javaHomeResolved = Resolve-ToolHome `
  -ExplicitPath $JavaHome `
  -EnvValue $env:JAVA_HOME `
  -RelativeMarker "bin\java.exe" `
  -Fallbacks @(
    $adoptiumJdk21,
    (Join-Path $env:ProgramFiles "Android\Android Studio\jbr"),
    $javaFromPath
  )

$androidHomeResolved = Resolve-ToolHome `
  -ExplicitPath $AndroidHome `
  -EnvValue $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }) `
  -RelativeMarker "platform-tools\adb.exe" `
  -Fallbacks @(
    (Join-Path $env:LOCALAPPDATA "Android\Sdk")
  )

if ([string]::IsNullOrWhiteSpace($maestroHomeResolved)) {
  throw "Maestro not found. Pass -MaestroHome <dir>, set MAESTRO_HOME, or install Maestro under ~/.maestro or <workspaceParent>\Tools\Maestro."
}
if ([string]::IsNullOrWhiteSpace($javaHomeResolved)) {
  throw "Java JDK not found. Pass -JavaHome <dir> or set JAVA_HOME."
}
if ([string]::IsNullOrWhiteSpace($androidHomeResolved)) {
  throw "Android SDK (platform-tools\adb.exe) not found. Pass -AndroidHome <dir> or set ANDROID_HOME."
}

$env:JAVA_HOME = $javaHomeResolved
$env:ANDROID_HOME = $androidHomeResolved
$env:ANDROID_SDK_ROOT = $androidHomeResolved
$env:MAESTRO_CLI_NO_ANALYTICS = "1"
$env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = "true"
$env:PATH = "$maestroHomeResolved\bin;$javaHomeResolved\bin;$androidHomeResolved\platform-tools;$env:PATH"

$adbExe = Join-Path $androidHomeResolved "platform-tools\adb.exe"
$maestroBat = Join-Path $maestroHomeResolved "bin\maestro.bat"

# 2. Verify connected device
$adbLines = & $adbExe devices | Select-String -Pattern "^([^\s]+)\s+device$"
$connectedDevices = @()
foreach ($m in $adbLines) {
  $connectedDevices += $m.Matches[0].Groups[1].Value
}

if ($connectedDevices.Count -eq 0) {
  throw "No authorized Android device detected by ADB."
}

if ([string]::IsNullOrWhiteSpace($DeviceId)) {
  if ($connectedDevices.Count -gt 1) {
    throw "Multiple ADB devices connected ($($connectedDevices -join ', ')). Pass -DeviceId explicitly."
  }
  $DeviceId = $connectedDevices[0]
} elseif ($connectedDevices -notcontains $DeviceId) {
  throw "Requested device '$DeviceId' is not connected in 'device' state. Connected: $($connectedDevices -join ', ')"
}

# Resolve flow paths to absolute paths before switching working dir
$resolvedFlows = @()
foreach ($fp in $FlowPaths) {
  $resolvedFlows += (Resolve-Path -Path $fp).Path
}

# 3. Prepare external results directory outside the repository tree
$resolvedResultsRoot = if (-not [string]::IsNullOrWhiteSpace($ResultsRoot)) {
  $ResultsRoot
} elseif (-not [string]::IsNullOrWhiteSpace($env:LIFTLOG_QA_RESULTS)) {
  $env:LIFTLOG_QA_RESULTS
} else {
  Join-Path $workspaceParent "liftlog-qa-results"
}
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$runDir = Join-Path $resolvedResultsRoot "$RunName-$timestamp"
$maestroOutDir = Join-Path $runDir "maestro-output"
$debugDir = Join-Path $runDir "debug"
$reportsDir = Join-Path $runDir "reports"
$logsDir = Join-Path $runDir "logs"

foreach ($dir in @($resolvedResultsRoot, $runDir, $maestroOutDir, $debugDir, $reportsDir, $logsDir)) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
}

$reportExt = switch ($ReportFormat) {
  "JUNIT" { "xml" }
  "HTML" { "html" }
  "HTML-DETAILED" { "html" }
  default { "txt" }
}
$reportFile = Join-Path $reportsDir "report.$reportExt"
$consoleLog = Join-Path $logsDir "maestro-console.log"

# 4. Record device & environment metadata
$prevPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$maestroVersion = (& $maestroBat --version 2>&1 | Out-String).Trim()
$javaVersion = (& "$javaHomeResolved\bin\java.exe" -version 2>&1 | ForEach-Object { "$_" } | Out-String).Trim()
$ErrorActionPreference = $prevPref
$model = (& $adbExe -s $DeviceId shell getprop ro.product.model | Out-String).Trim()
$androidRel = (& $adbExe -s $DeviceId shell getprop ro.build.version.release | Out-String).Trim()
$androidSdk = (& $adbExe -s $DeviceId shell getprop ro.build.version.sdk | Out-String).Trim()
$pkgDump = (& $adbExe -s $DeviceId shell dumpsys package com.liftlog.app | Select-String -Pattern "versionName|versionCode|minSdk|targetSdk|flags=" | Out-String).Trim()

@(
  "Timestamp: $(Get-Date -Format o)"
  "DeviceId: $DeviceId"
  "Model: $model"
  "Android: $androidRel (SDK $androidSdk)"
  "Maestro: $maestroVersion"
  "Java: $javaVersion"
  "Flows: $($resolvedFlows -join '; ')"
  "Package com.liftlog.app:"
  $pkgDump
) | Set-Content -Path (Join-Path $logsDir "device-info.txt") -Encoding UTF8

# 5. Clear logcat buffer right before launch and test run
& $adbExe -s $DeviceId logcat -c

# 6. Force-stop running app process (preserving all app data) and launch LiftLog via ADB (uid=2000)
if (-not $SkipLaunch) {
  Write-Output "Stopping any running com.liftlog.app process (preserving app data)..."
  $prevErrorPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & $adbExe -s $DeviceId shell am force-stop com.liftlog.app 2>&1 | ForEach-Object { "$_" } | Out-Null
  $stopExit = $LASTEXITCODE
  $ErrorActionPreference = $prevErrorPref
  if ($stopExit -ne 0) {
    throw "ADB force-stop failed with exit code $stopExit"
  }

  Write-Output "Launching com.liftlog.app/.MainActivity via ADB..."
  $prevErrorPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $launchOut = (& $adbExe -s $DeviceId shell am start -W -n com.liftlog.app/.MainActivity 2>&1 | ForEach-Object { "$_" } | Out-String).Trim()
  $launchExit = $LASTEXITCODE
  $ErrorActionPreference = $prevErrorPref
  Write-Output $launchOut
  $launchOut | Out-File -FilePath (Join-Path $logsDir "adb-launch.txt") -Encoding UTF8
  if ($launchExit -ne 0) {
    throw "ADB launch failed with exit code $launchExit"
  }
  Start-Sleep -Seconds 2
}

# 7. Execute Maestro inside $runDir so no temporary files touch the repo
$maestroArgs = @(
  "test",
  "--udid", $DeviceId,
  "--no-ansi",
  "--test-output-dir", $maestroOutDir,
  "--debug-output", $debugDir,
  "--format", $ReportFormat
)
if ($ReportFormat -ne "NOOP") {
  $maestroArgs += @("--output", $reportFile)
}
if ($NoReinstallDriver) {
  $maestroArgs += "--no-reinstall-driver"
}
$maestroArgs += $resolvedFlows

Write-Output "Run directory: $runDir"
Write-Output "Executing: $maestroBat $($maestroArgs -join ' ')"

Push-Location $runDir
$exitCode = 0
try {
  $prevErrorPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & $maestroBat @maestroArgs 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $consoleLog
  $exitCode = $LASTEXITCODE
  $ErrorActionPreference = $prevErrorPref
} finally {
  Pop-Location
}

# 8. Capture ADB logcat & crash/error extract after test completion
$fullLogPath = Join-Path $logsDir "adb-logcat-full.txt"
$filteredLogPath = Join-Path $logsDir "adb-logcat-filtered.txt"
$prevErrorPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $adbExe -s $DeviceId logcat -d -v time 2>&1 | ForEach-Object { "$_" } | Out-File -FilePath $fullLogPath -Encoding UTF8
$ErrorActionPreference = $prevErrorPref
Select-String -Path $fullLogPath -Pattern "com\.liftlog\.app|AndroidRuntime|FATAL EXCEPTION|chromium|Capacitor|System\.err|maestro|UiAutomation|SecurityException|INSTALL_FAILED" |
  ForEach-Object { $_.Line } |
  Out-File -FilePath $filteredLogPath -Encoding UTF8

# Capture final device screen state via ADB as fallback evidence
$finalScreen = Join-Path $maestroOutDir "adb-final-screen.png"
$adbProc = Start-Process -FilePath $adbExe -ArgumentList @("-s", $DeviceId, "exec-out", "screencap", "-p") -NoNewWindow -PassThru -Wait -RedirectStandardOutput $finalScreen

Write-Output "=== RUN COMPLETE ==="
Write-Output "Maestro exit code: $exitCode"
Write-Output "Results directory: $runDir"
exit $exitCode
