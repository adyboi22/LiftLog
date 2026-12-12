param(
  [string]$BackupFile = "",

  [string]$DeviceId = "",

  [string]$AndroidHome = "",

  [string]$BaselineDir = "",

  [switch]$PullFromAppCache,

  [switch]$PullFromDownloads
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$workspaceParent = Split-Path -Parent $repoRoot

$adbFromPath = Get-Command adb.exe -ErrorAction SilentlyContinue
$androidSdkCandidates = @()
if (-not [string]::IsNullOrWhiteSpace($AndroidHome)) { $androidSdkCandidates += $AndroidHome }
if (-not [string]::IsNullOrWhiteSpace($env:ANDROID_HOME)) { $androidSdkCandidates += $env:ANDROID_HOME }
if (-not [string]::IsNullOrWhiteSpace($env:ANDROID_SDK_ROOT)) { $androidSdkCandidates += $env:ANDROID_SDK_ROOT }
if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { $androidSdkCandidates += (Join-Path $env:LOCALAPPDATA "Android\Sdk") }

$adbExe = ""
foreach ($sdkRoot in $androidSdkCandidates) {
  $candidate = Join-Path $sdkRoot "platform-tools\adb.exe"
  if (Test-Path $candidate) {
    $adbExe = $candidate
    break
  }
}
if ([string]::IsNullOrWhiteSpace($adbExe) -and $adbFromPath) {
  $adbExe = $adbFromPath.Source
}

$resolvedBaselineDir = if (-not [string]::IsNullOrWhiteSpace($BaselineDir)) {
  $BaselineDir
} elseif (-not [string]::IsNullOrWhiteSpace($env:LIFTLOG_QA_RESULTS)) {
  Join-Path $env:LIFTLOG_QA_RESULTS "baseline-backup"
} else {
  Join-Path $workspaceParent "liftlog-qa-results\baseline-backup"
}

if ($PullFromAppCache -or $PullFromDownloads) {
  New-Item -ItemType Directory -Force -Path $resolvedBaselineDir | Out-Null
}

function Resolve-AdbDevice {
  param([string]$RequestedId)
  if ([string]::IsNullOrWhiteSpace($adbExe) -or -not (Test-Path $adbExe)) {
    throw "ADB not found. Pass -AndroidHome <sdkDir>, set ANDROID_HOME, or ensure adb.exe is on PATH."
  }
  $adbLines = & $adbExe devices | Select-String -Pattern "^([^\s]+)\s+device$"
  $devices = @()
  foreach ($m in $adbLines) {
    $devices += $m.Matches[0].Groups[1].Value
  }
  if ($devices.Count -eq 0) {
    throw "No authorized Android device detected by ADB."
  }
  if ([string]::IsNullOrWhiteSpace($RequestedId)) {
    if ($devices.Count -gt 1) {
      throw "Multiple ADB devices connected ($($devices -join ', ')). Pass -DeviceId explicitly."
    }
    return $devices[0]
  }
  if ($devices -notcontains $RequestedId) {
    throw "Device '$RequestedId' not connected in 'device' state."
  }
  return $RequestedId
}

if ($PullFromAppCache -and $PullFromDownloads) {
  throw "Choose either -PullFromAppCache or -PullFromDownloads, not both."
}

if ($PullFromAppCache) {
  $dev = Resolve-AdbDevice -RequestedId $DeviceId
  $cacheList = (& $adbExe -s $dev shell run-as com.liftlog.app ls -1t cache 2>&1 | ForEach-Object { "$_" })
  $latest = $cacheList | Where-Object { $_ -match "^liftlog-backup-.*\.json$" } | Select-Object -First 1
  if (-not $latest) {
    throw "No liftlog-backup-*.json file found in com.liftlog.app cache. Tap 'Export JSON' in LiftLog Settings first."
  }
  $latest = $latest.Trim()
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $BackupFile = Join-Path $resolvedBaselineDir "$stamp-$latest"
  Write-Output "Pulling cache/$latest from device $dev to $BackupFile..."
  $proc = Start-Process -FilePath $adbExe -ArgumentList @("-s", $dev, "exec-out", "run-as", "com.liftlog.app", "cat", "cache/$latest") -NoNewWindow -PassThru -Wait -RedirectStandardOutput $BackupFile
  if ($proc.ExitCode -ne 0) {
    throw "Failed to pull cache/$latest via run-as (exit $($proc.ExitCode))."
  }
} elseif ($PullFromDownloads) {
  $dev = Resolve-AdbDevice -RequestedId $DeviceId
  $dlList = (& $adbExe -s $dev shell ls -1t /sdcard/Download/liftlog-backup-*.json 2>&1 | ForEach-Object { "$_" })
  $latestPath = $dlList | Where-Object { $_ -match "liftlog-backup-.*\.json$" } | Select-Object -First 1
  if (-not $latestPath) {
    throw "No liftlog-backup-*.json found in /sdcard/Download on device $dev."
  }
  $latestPath = $latestPath.Trim()
  $leaf = Split-Path -Leaf $latestPath
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $BackupFile = Join-Path $resolvedBaselineDir "$stamp-$leaf"
  Write-Output "Pulling $latestPath from device $dev to $BackupFile..."
  & $adbExe -s $dev pull $latestPath $BackupFile
  if ($LASTEXITCODE -ne 0) {
    throw "adb pull failed with exit code $LASTEXITCODE"
  }
}

if ([string]::IsNullOrWhiteSpace($BackupFile)) {
  throw "Provide -BackupFile <path>, -PullFromAppCache, or -PullFromDownloads."
}

if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

$raw = Get-Content -Path $BackupFile -Raw -Encoding UTF8
if ([string]::IsNullOrWhiteSpace($raw)) {
  throw "Backup file is empty: $BackupFile"
}

try {
  $parsed = $raw | ConvertFrom-Json
} catch {
  throw "Backup file is not valid JSON: $($_.Exception.Message)"
}

# Validate LiftLog schema contract (mirrors src/db/backup.ts)
if ($parsed.app -ne "LiftLog") {
  throw "Invalid app identifier: expected 'LiftLog', got '$($parsed.app)'."
}
if ($null -eq $parsed.formatVersion -or ($parsed.formatVersion -isnot [int] -and $parsed.formatVersion -isnot [long])) {
  throw "Invalid formatVersion: '$($parsed.formatVersion)'."
}
if ($parsed.formatVersion -lt 1 -or $parsed.formatVersion -gt 1) {
  throw "Unsupported formatVersion: $($parsed.formatVersion) (expected 1)."
}
if ([string]::IsNullOrWhiteSpace($parsed.exportedAt)) {
  throw "Missing exportedAt timestamp."
}
[void][DateTimeOffset]::Parse($parsed.exportedAt)

if ($null -eq $parsed.data) {
  throw "Missing 'data' section in backup."
}

foreach ($field in @("workouts", "customExercises", "routines", "sessions")) {
  if ($null -eq $parsed.data.$field) {
    throw "Missing required array field 'data.$field'."
  }
}

function Test-CalendarDateKey {
  param([string]$DateKey)
  if ($DateKey -notmatch "^(\d{4})-(\d{2})-(\d{2})$") { return $false }
  try {
    [void][DateTime]::ParseExact($DateKey, "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture)
    return $true
  } catch {
    return $false
  }
}

$invalidDates = @()
foreach ($w in @($parsed.data.workouts)) {
  if (-not (Test-CalendarDateKey $w.date)) { $invalidDates += "workout:$($w.id)=$($w.date)" }
}
foreach ($s in @($parsed.data.sessions)) {
  if (-not (Test-CalendarDateKey $s.date)) { $invalidDates += "session:$($s.id)=$($s.date)" }
}
if ($invalidDates.Count -gt 0) {
  throw "Invalid calendar date(s) detected: $($invalidDates -join ', ')"
}

$workoutsCount = @($parsed.data.workouts).Count
$routinesCount = @($parsed.data.routines).Count
$sessionsCount = @($parsed.data.sessions).Count
$customExCount = @($parsed.data.customExercises).Count
$hasActive = $null -ne $parsed.data.activeWorkout
$hasTimer = $null -ne $parsed.data.restTimer
$sha256 = (Get-FileHash -Path $BackupFile -Algorithm SHA256).Hash

$reportPath = "$BackupFile.verified.txt"
$summary = @(
  "LiftLog Backup Verification: VALID"
  "File: $BackupFile"
  "Size (bytes): $((Get-Item $BackupFile).Length)"
  "SHA256: $sha256"
  "App: $($parsed.app)"
  "Format Version: $($parsed.formatVersion)"
  "DB Version: $($parsed.dbVersion)"
  "Exported At: $($parsed.exportedAt)"
  "Counts:"
  "  Workouts: $workoutsCount"
  "  Routines: $routinesCount"
  "  Sessions: $sessionsCount"
  "  Custom Exercises: $customExCount"
  "  Active Workout Present: $hasActive"
  "  Rest Timer Present: $hasTimer"
)
$summary | Set-Content -Path $reportPath -Encoding UTF8
$summary | ForEach-Object { Write-Output $_ }
Write-Output "Verification receipt saved to: $reportPath"
