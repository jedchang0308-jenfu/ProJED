param([string]$PostgresBin = '', [switch]$DatabaseOnly, [switch]$CalendarOnly, [switch]$QuickUpgradeOnly, [switch]$RememberedDeviceOnly, [switch]$ReleaseRecoveryOnly, [switch]$HealthOnly, [switch]$CapacityOnly, [switch]$AiOnly, [switch]$AiEffectsOnly, [switch]$AiRecoveryOnly, [switch]$AdmissionRecoveryOnly)

$ErrorActionPreference = 'Stop'
if($AiEffectsOnly){$AiOnly=$true}
if ($AdmissionRecoveryOnly) {
  if ($AiOnly -or $AiEffectsOnly -or $CalendarOnly -or $QuickUpgradeOnly -or $RememberedDeviceOnly -or $ReleaseRecoveryOnly -or $DatabaseOnly -or $HealthOnly -or $CapacityOnly) {
    throw 'Admission recovery requires an exclusive nonce database.'
  }
  $AiRecoveryOnly=$true
}
if($AiRecoveryOnly){$AiOnly=$true}
if ($HealthOnly -and $CapacityOnly) { throw 'Select one focused verifier.' }
if (($CapacityOnly -or $HealthOnly) -and ($DatabaseOnly -or $CalendarOnly -or $QuickUpgradeOnly -or $RememberedDeviceOnly -or $ReleaseRecoveryOnly -or $AiOnly)) { throw 'Health and capacity each require their own fixture.' }
if ($CalendarOnly -and $QuickUpgradeOnly) { throw 'Select one focused verifier.' }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$candidateRoot = $projectRoot
if ($AdmissionRecoveryOnly) {
  $projectRoot = (Resolve-Path (Join-Path $candidateRoot 'output/admission-bridge')).Path
  $bridgeCommit = git -C $projectRoot rev-parse HEAD
  if ($LASTEXITCODE -ne 0 -or $bridgeCommit -cne '7815349b7e8e97ffc51c8dd9ecf279f9957960f1') { throw 'Unexpected recovery source' }
}
Set-Location -LiteralPath $projectRoot
$profilePath = 'config/dev-139/s3-read-disposable.profile.json'
$profile = Get-Content -LiteralPath $profilePath -Raw | ConvertFrom-Json

$systemDrive = Get-PSDrive -Name ([IO.Path]::GetPathRoot($env:TEMP).TrimEnd('\').TrimEnd(':')) -ErrorAction Stop
if ($systemDrive.Free -lt 512MB) { throw 'DEV-139 S3 requires at least 512 MiB free on the temp drive.' }

if (-not $PostgresBin) {
  $initdbCommand = Get-Command initdb.exe -ErrorAction Stop
  $PostgresBin = Split-Path -Parent $initdbCommand.Source
}
$pgConfig = Join-Path $PostgresBin 'pg_config.exe'
$versionText = (& $pgConfig --version) -join ''
if ($versionText -notmatch 'PostgreSQL\s+(\d+)') { throw "Cannot determine PostgreSQL version: $versionText" }
$postgresMajor = [int]$Matches[1]
if ($postgresMajor -notin @($profile.database.supportedPostgresMajors)) {
  throw "DEV-139 S3 supports PostgreSQL majors $($profile.database.supportedPostgresMajors -join ', '); found $postgresMajor."
}

$nonce = ([guid]::NewGuid().ToString('N')).ToLowerInvariant()
$databaseName = "dev139_s3_$nonce"
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "projed-dev139-s3-$nonce"
$dataPath = Join-Path $tempRoot 'data'
$logPath = Join-Path $tempRoot 'postgres.log'
$pwFile = Join-Path $tempRoot 'bootstrap.pw'
$bootstrapRuntime = Join-Path $tempRoot 'bootstrap-runtime.sql'
$bindingPath = Join-Path $tempRoot 'binding.json'
$started = $false

$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = ([Net.IPEndPoint]$listener.LocalEndpoint).Port
$listener.Stop()

$adminPassword = ([guid]::NewGuid().ToString('N'))
$migratorPassword = ([guid]::NewGuid().ToString('N'))
$importerPassword = ([guid]::NewGuid().ToString('N'))
$runtimePassword = ([guid]::NewGuid().ToString('N'))

function Invoke-PgTool([string]$Name, [string[]]$Arguments) {
  $tool = Join-Path $PostgresBin $Name
  if ($Name -eq 'pg_ctl.exe') {
    # pg_ctl spawns a long-lived postmaster; keep its inherited streams out of the verifier pipeline.
    $pgOut = Join-Path $tempRoot 'pg-ctl.stdout.log'
    $pgErr = Join-Path $tempRoot 'pg-ctl.stderr.log'
    $pgArguments = ($Arguments | ForEach-Object { '"' + $_.Replace('"', '\"') + '"' }) -join ' '
    $pgLauncher = Start-Process -FilePath $tool -ArgumentList $pgArguments -WindowStyle Hidden -PassThru -RedirectStandardOutput $pgOut -RedirectStandardError $pgErr
    if (-not $pgLauncher.WaitForExit(30000)) { throw 'Task pg_ctl exceeded its 30 second deadline.' }
    # Windows PowerShell 5 can still expose a null ExitCode after both waits.
    # In that case use the exact nonce port as provider readback; -w means a
    # successful pg_ctl start/stop must already have reached this state.
    $pgLauncher.WaitForExit()
    $pgExitCode = $pgLauncher.ExitCode
    if ($null -eq $pgExitCode) {
      $expectedState = if ($Arguments -contains 'start') { Test-PortOpen -TargetPort $port } else { -not (Test-PortOpen -TargetPort $port) }
      if (-not $expectedState) {
        Get-Content -LiteralPath $pgErr -ErrorAction SilentlyContinue | Write-Output
        throw 'pg_ctl exit code was unavailable and the nonce port state did not confirm completion.'
      }
    } elseif ($pgExitCode -ne 0) {
      Get-Content -LiteralPath $pgErr -ErrorAction SilentlyContinue | Write-Output
      throw "pg_ctl failed with exit code $pgExitCode"
    }
    return
  }
  & $tool @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE" }
}

function Test-PortOpen([int]$TargetPort) {
  $client = [Net.Sockets.TcpClient]::new()
  try {
    $connect = $client.ConnectAsync('127.0.0.1', $TargetPort)
    if (-not $connect.Wait(500)) { return $false }
    return $client.Connected
  }
  catch { return $false }
  finally { $client.Dispose() }
}

function Get-Sha256([string]$Path) {
  $stream = [IO.File]::OpenRead((Resolve-Path -LiteralPath $Path))
  try {
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $algorithm.Dispose() }
  }
  finally { $stream.Dispose() }
}

try {
  New-Item -ItemType Directory -Path $tempRoot -ErrorAction Stop | Out-Null
  [IO.File]::WriteAllText($pwFile, $adminPassword, [Text.UTF8Encoding]::new($false))
  $bootstrapSql = [IO.File]::ReadAllText((Join-Path $projectRoot 'qa/dev-139/s1/bootstrap.sql'))
  $bootstrapSql = $bootstrapSql.Replace('__MIGRATOR_PASSWORD__', $migratorPassword).Replace('__IMPORTER_PASSWORD__', $importerPassword).Replace('__RUNTIME_PASSWORD__', $runtimePassword)
  [IO.File]::WriteAllText($bootstrapRuntime, $bootstrapSql, [Text.UTF8Encoding]::new($false))
  Invoke-PgTool 'initdb.exe' @('-D', $dataPath, '-U', 'postgres', '--auth-local=trust', '--auth-host=scram-sha-256', '--pwfile', $pwFile, '--encoding=UTF8', '--no-locale')
  Invoke-PgTool 'pg_ctl.exe' @('-D', $dataPath, '-l', $logPath, '-o', "-h 127.0.0.1 -p $port", '-w', 'start')
  $started = $true

  $env:PGPASSWORD = $adminPassword
  Invoke-PgTool 'psql.exe' @('-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', $bootstrapRuntime)
  Invoke-PgTool 'psql.exe' @('-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', "CREATE DATABASE $databaseName OWNER projed_owner_disposable")
  Invoke-PgTool 'psql.exe' @('-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', $databaseName, '-v', 'ON_ERROR_STOP=1', '-c', "REVOKE CREATE, TEMP ON DATABASE $databaseName FROM PUBLIC")
  Invoke-PgTool 'psql.exe' @('-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', $databaseName, '-v', 'ON_ERROR_STOP=1', '-c', "GRANT CONNECT ON DATABASE $databaseName TO projed_migrator_disposable, projed_importer_disposable, projed_runtime_disposable")

  $profileHash = Get-Sha256 -Path $profilePath
  $migrationHashes = [ordered]@{}
  foreach ($migration in @($profile.migrations)) {
    $migrationHashes[$migration.path] = Get-Sha256 -Path $migration.path
  }
  $staticHash = Get-Sha256 -Path 'qa/dev-139/s1/static/index.html'
  $binding = [ordered]@{
    databaseName = $databaseName
    databasePort = $port
    runtimeRole = 'projed_runtime_disposable'
    profileSha256 = $profileHash
    migrationSha256 = $migrationHashes
    staticFixtureSha256 = $staticHash
  }
  [IO.File]::WriteAllText($bindingPath, ($binding | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))

  if (-not $CapacityOnly -and -not $HealthOnly -and -not $DatabaseOnly -and -not $CalendarOnly -and -not $QuickUpgradeOnly -and -not $RememberedDeviceOnly -and -not $ReleaseRecoveryOnly -and -not $AiOnly) {
    $env:PROJED_RELEASE_ID = "dev139-local-ui-$($nonce.Substring(0,8))"
    npm.cmd run build:dev-139:cloud-run
    if ($LASTEXITCODE -ne 0) { throw 'DEV-139 HTTP frontend candidate build failed' }
  }

  $encodedMigrator = [Uri]::EscapeDataString($migratorPassword)
  $encodedRuntime = [Uri]::EscapeDataString($runtimePassword)
  $env:PROJED_SOURCE_PROFILE = $profilePath
  $env:PROJED_RUNTIME_BINDING_FILE = $bindingPath
  $env:PROJED_MIGRATOR_DATABASE_URL = "postgresql://projed_migrator_disposable:${encodedMigrator}@127.0.0.1:$port/$databaseName"
  $bridgeChecks = @()
  if (-not $CalendarOnly -and -not $QuickUpgradeOnly) {
    $env:PROJED_ENV = 'disposable'
    $env:PROJED_APP_ENTRY = 'main'
    $env:PROJED_DATABASE_URL = "postgresql://projed_runtime_disposable:${encodedRuntime}@127.0.0.1:$port/$databaseName"
    $predecessorArgument = if ($AiRecoveryOnly) { '61' } elseif ($ReleaseRecoveryOnly) { '55' } elseif ($CapacityOnly -or $HealthOnly -or $RememberedDeviceOnly) { '59' } else { '54' }
    $bridgeLines = @(& npx.cmd tsx qa/dev-139/s3/prepare-origin-bridge-predecessor-pg.ts $predecessorArgument)
    $bridgeExitCode = $LASTEXITCODE
    $bridgeLines | ForEach-Object { Write-Output $_ }
    if ($bridgeExitCode -ne 0) { throw 'DEV-139 actual predecessor schema bridge verification failed' }
    $bridgeResult = $bridgeLines[-1] | ConvertFrom-Json
    if ($bridgeResult.status -cne 'PASS' -or $bridgeResult.checks -isnot [array] -or @($bridgeResult.checks).Count -eq 0) {
      throw 'DEV-139 predecessor bridge result is invalid'
    }
    $bridgeChecks = @($bridgeResult.checks)
  }
  if (-not $ReleaseRecoveryOnly) {
    npm.cmd run migrate:dev-139:s3:disposable
    if ($LASTEXITCODE -ne 0) { throw 'DEV-139 S3 migration failed' }
    npm.cmd run migrate:dev-139:s3:disposable
    if ($LASTEXITCODE -ne 0) { throw 'DEV-139 S3 migration idempotency check failed' }
  }

  $env:PGPASSWORD = $adminPassword
  Invoke-PgTool 'psql.exe' @('-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', $databaseName, '-v', 'ON_ERROR_STOP=1', '-f', 'qa/dev-139/s3/seed.sql')
  if ($DatabaseOnly -or $env:DEV139_BROWSER_SMOKE -eq "true") {
    Invoke-PgTool 'psql.exe' @('-X', '-h', '127.0.0.1', '-p', "$port", '-U', 'postgres', '-d', $databaseName, '-v', 'ON_ERROR_STOP=1', '-f', 'qa/dev-148/schema-rehearsal.sql')
  }

  $env:PROJED_ENV = 'disposable'
  $env:PROJED_APP_ENTRY = 'main'
  $env:PROJED_DATABASE_URL = "postgresql://projed_runtime_disposable:${encodedRuntime}@127.0.0.1:$port/$databaseName"
  # Fixture-only administrative access, bound to this nonce database. The
  # verifier never logs this value; the runtime still uses its restricted role.
  $env:PROJED_QA_MEETING_ADMIN_URL = "postgresql://postgres:${adminPassword}@127.0.0.1:$port/$databaseName"
  $env:PROJED_DEV139_BROWSER_SMOKE = if ($CapacityOnly -or $DatabaseOnly -or $CalendarOnly -or $QuickUpgradeOnly -or $RememberedDeviceOnly -or $ReleaseRecoveryOnly -or $AiOnly) { '0' } else { '1' }
  $env:PORT = '0'
  $verifierPath = if ($AdmissionRecoveryOnly) { Join-Path $candidateRoot 'qa/dev-144/verify-admission-recovery.ts' } elseif ($AiRecoveryOnly) { 'qa/dev-144/verify-recovery-pg.ts' } elseif ($AiEffectsOnly) { 'qa/dev-144/verify-effects-pg.ts' } elseif ($AiOnly) { 'qa/dev-144/verify-pg.ts' } elseif ($CapacityOnly) { 'qa/dev-139/s3/verify-capacity-pg.ts' } elseif ($HealthOnly) { 'qa/dev-139/s3/verify-health.mjs' } elseif ($ReleaseRecoveryOnly) { 'qa/dev-139/s3/verify-release-recovery-pg.ts' } elseif ($RememberedDeviceOnly) { 'qa/dev-139/s3/verify-remembered-device-only-pg.ts' } elseif ($QuickUpgradeOnly) { 'qa/dev-139/s3/verify-quick-upgrade-only-pg.ts' } elseif ($CalendarOnly) { 'qa/dev-139/s3/verify-calendar-machine-only-pg.ts' } else { 'qa/dev-139/s3/verify-pg.ts' }
  $verifierLines = @(& npx.cmd tsx $verifierPath)
  $verifierExitCode = $LASTEXITCODE
  $verifierLines | ForEach-Object { Write-Output $_ }
  if ($verifierExitCode -ne 0) { throw 'DEV-139 S3 PostgreSQL verifier failed' }
  # The verifier owns its executed checks. Do not maintain a second case list
  # here: new product regressions otherwise disappear from the saved receipt.
  $verifierResult = $verifierLines[-1] | ConvertFrom-Json
  if ($verifierResult.status -cne 'PASS' -or $verifierResult.checks -isnot [array] -or
      @($verifierResult.checks).Count -eq 0) {
    throw 'DEV-139 S3 PostgreSQL verifier result is invalid'
  }

  $attempt = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ') + "-$($nonce.Substring(0,8))"
  $evidenceDir = Join-Path $candidateRoot "output/qa/dev-139/s3/$attempt"
  New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null
  $result = [ordered]@{
    status = 'PASS'
    evidenceLevel = if ($AdmissionRecoveryOnly) { 'DEV144_70_TO_71_TO_72_TO_74_ADMISSION_RECOVERY_NATIVE_PG' } elseif ($AiRecoveryOnly) { 'DEV144_61_TO_74_FORWARD_RECOVERY_NATIVE_PG' } elseif ($AiEffectsOnly) { 'DEV144_AI_AUDIO_INVITATION_SYNTHETIC_PG' } elseif ($AiOnly) { 'DEV144_AI_APP_SYNTHETIC_PG' } elseif ($CapacityOnly) { 'DEV139_DISPOSABLE_POOL_CAPACITY' } elseif ($HealthOnly) { 'DEV139_HEALTH_LOCAL_SIMULATED_SSO' } elseif ($ReleaseRecoveryOnly) { 'DEV139_55_TO_59_FORWARD_RECOVERY_NATIVE_PG' } elseif ($RememberedDeviceOnly) { 'DEV143_DEVICE_SESSION_LOCAL_ACCEPTANCE' } elseif ($QuickUpgradeOnly) { 'A06_QUICK_BACKEND_UPGRADE_LOCAL_ACCEPTANCE' } elseif ($CalendarOnly) { 'CALENDAR_MACHINE_LOCAL_ACCEPTANCE' } elseif ($DatabaseOnly) { 'S3_DOMAIN_HTTP_DB_LOCAL_ACCEPTANCE' } else { 'S3_DOMAIN_CORE_LOCAL_ACCEPTANCE' }
    browserSmoke = if ($QuickUpgradeOnly) { 'PASS' } elseif ($CapacityOnly -or $DatabaseOnly -or $CalendarOnly -or $RememberedDeviceOnly -or $ReleaseRecoveryOnly -or $AiOnly) { 'NOT_RUN' } else { 'PASS' }
    postgres = $versionText
    node = (& node --version) -join ''
    databaseName = $databaseName
    port = $port
    profileSha256 = $profileHash
    migrationSha256 = $migrationHashes
    checks = @('migration-apply', 'migration-idempotent') + $bridgeChecks + @($verifierResult.checks)
  }
  if ($AdmissionRecoveryOnly) { $result.recovery = $verifierResult.recovery }
  if ($CapacityOnly) { $result.capacity = $verifierResult.capacity }
  $result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $evidenceDir 'result.json') -Encoding utf8
  Write-Output ("DEV139_S3_RESULT=PASS databaseOnly={0} output={1}" -f [bool]$DatabaseOnly, $evidenceDir)
}
finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:PROJED_MIGRATOR_DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:PROJED_DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:PROJED_QA_MEETING_ADMIN_URL -ErrorAction SilentlyContinue
  Remove-Item Env:PROJED_DEV139_BROWSER_SMOKE -ErrorAction SilentlyContinue
  Remove-Item Env:PROJED_RELEASE_ID -ErrorAction SilentlyContinue
  $cleanupSafe = -not $started
  if ($started) {
    Invoke-PgTool 'pg_ctl.exe' @('-D', $dataPath, '-m', 'fast', '-w', 'stop')
    $cleanupSafe = -not (Test-PortOpen -TargetPort $port)
  }
  Remove-Item -LiteralPath $pwFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $bootstrapRuntime -Force -ErrorAction SilentlyContinue
  $resolvedTempBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  $resolvedTarget = [IO.Path]::GetFullPath($tempRoot)
  if ($cleanupSafe -and $resolvedTarget.StartsWith($resolvedTempBase, [StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolvedTarget) -like 'projed-dev139-s3-*') {
    Remove-Item -LiteralPath $resolvedTarget -Recurse -Force -ErrorAction SilentlyContinue
  } elseif (-not $cleanupSafe) {
    throw "DEV-139 S3 cleanup blocked: task PostgreSQL or port $port is still active; preserved $resolvedTarget"
  } else {
    throw "DEV-139 S3 cleanup refused unexpected temp path: $resolvedTarget"
  }
}
