[CmdletBinding()]
param(
  [ValidateSet("start", "watch", "stop", "restart", "status", "install", "uninstall")]
  [string]$Action = "start",
  [string]$HostName = "127.0.0.1",
  [int]$Port = 1040
)

$ErrorActionPreference = "Stop"

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$StateRoot = Join-Path $env:LOCALAPPDATA "ProJED\local-test-server-$Port"
$PidPath = Join-Path $StateRoot "dev-test-server.pid"
$WatchPidPath = Join-Path $StateRoot "dev-test-server-watch.pid"
$LogPath = Join-Path $StateRoot "dev-test-server.log"
$ControlLogPath = Join-Path $StateRoot "dev-test-server-control.log"
$WatchLogPath = Join-Path $StateRoot "dev-test-server-watch.log"
$WatchProcessLogPath = Join-Path $StateRoot "dev-test-server-watch-process.log"
$TaskName = "ProJED Local Test Server"
$CanonicalHostName = "localhost"
$StartupCommandPath = Join-Path ([Environment]::GetFolderPath("Startup")) "ProJED Local Test Server.cmd"
$StartupScriptPath = Join-Path $StateRoot "start-local-test-server.ps1"
$Url = "http://${CanonicalHostName}:${Port}/"

function Ensure-StateRoot {
  New-Item -ItemType Directory -Force -Path $StateRoot | Out-Null
}

function Get-Listener {
  try {
    Get-NetTCPConnection -LocalAddress $HostName -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1
  } catch {
    $null
  }
}

function Get-CommandLine {
  param([int]$ProcessId)

  try {
    (Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId").CommandLine
  } catch {
    ""
  }
}

function Test-ProcessOwned {
  param([int]$ProcessId)

  $knownPids = @()
  $wrapperPid = Get-WrapperPid
  $watcherPid = Get-WatcherPid
  if ($wrapperPid) { $knownPids += $wrapperPid }
  if ($watcherPid) { $knownPids += $watcherPid }

  $currentPid = $ProcessId
  $projectMarker = $ProjectRoot.ToLowerInvariant()
  for ($depth = 0; $depth -lt 12 -and $currentPid -gt 0; $depth++) {
    if ($knownPids -contains $currentPid) {
      return $true
    }

    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $currentPid" -ErrorAction SilentlyContinue
    if (-not $processInfo) {
      break
    }

    $commandLine = ([string]$processInfo.CommandLine).ToLowerInvariant()
    if ($commandLine.Contains($projectMarker)) {
      return $true
    }

    $parentPid = [int]$processInfo.ParentProcessId
    if ($parentPid -eq $currentPid) {
      break
    }
    $currentPid = $parentPid
  }

  return $false
}

function Test-AppReachable {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

function Get-WrapperPid {
  if (-not (Test-Path $PidPath)) {
    return $null
  }

  $rawPid = (Get-Content $PidPath -ErrorAction SilentlyContinue | Select-Object -First 1)
  $parsedPid = 0
  if ([int]::TryParse($rawPid, [ref]$parsedPid)) {
    return $parsedPid
  }

  return $null
}

function Get-WatcherPid {
  if (-not (Test-Path $WatchPidPath)) {
    return $null
  }

  $rawPid = (Get-Content $WatchPidPath -ErrorAction SilentlyContinue | Select-Object -First 1)
  $parsedPid = 0
  if ([int]::TryParse($rawPid, [ref]$parsedPid)) {
    return $parsedPid
  }

  return $null
}

function Show-Status {
  $listener = Get-Listener
  $wrapperPid = Get-WrapperPid
  $watcherPid = Get-WatcherPid
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue

  if ($listener) {
    $ownerPid = [int]$listener.OwningProcess
    Write-Host "RUNNING $Url"
    Write-Host "listener_pid=$ownerPid"
    Write-Host "listener_command=$(Get-CommandLine -ProcessId $ownerPid)"
  } else {
    Write-Host "STOPPED $Url"
  }

  if ($wrapperPid) {
    $wrapper = Get-Process -Id $wrapperPid -ErrorAction SilentlyContinue
    if ($wrapper) {
      Write-Host "wrapper_pid=$wrapperPid"
    } else {
      Write-Host "wrapper_pid=$wrapperPid (stale)"
    }
  }

  if ($watcherPid) {
    $watcher = Get-Process -Id $watcherPid -ErrorAction SilentlyContinue
    if ($watcher) {
      Write-Host "watcher_pid=$watcherPid"
    } else {
      Write-Host "watcher_pid=$watcherPid (stale)"
    }
  }

  if ($task) {
    Write-Host "scheduled_task=installed state=$($task.State)"
  } else {
    Write-Host "scheduled_task=not_installed"
  }

  if (Test-Path $StartupCommandPath) {
    Write-Host "startup_command=installed path=$StartupCommandPath"
  } else {
    Write-Host "startup_command=not_installed"
  }

  if (Test-Path $StartupScriptPath) {
    Write-Host "startup_script=installed path=$StartupScriptPath"
  } else {
    Write-Host "startup_script=not_installed"
  }

  Write-Host "log=$LogPath"
  Write-Host "control_log=$ControlLogPath"
  Write-Host "watch_log=$WatchLogPath"
  Write-Host "watch_process_log=$WatchProcessLogPath"
}

function Start-Server {
  Ensure-StateRoot

  $listener = Get-Listener
  if ($listener) {
    if (-not (Test-ProcessOwned -ProcessId ([int]$listener.OwningProcess))) {
      Write-Host "PORT_OCCUPIED_UNOWNED $Url"
      Write-Host "listener_pid=$($listener.OwningProcess)"
      Write-Host "listener_command=$(Get-CommandLine -ProcessId ([int]$listener.OwningProcess))"
      exit 2
    }

    if (-not (Test-AppReachable)) {
      Write-Host "LISTENER_PRESENT_HTTP_UNREACHABLE $Url"
      Write-Host "listener_pid=$($listener.OwningProcess)"
      exit 1
    }

    Write-Host "RUNNING $Url"
    Write-Host "listener_pid=$($listener.OwningProcess)"
    return
  }

  $stamp = Get-Date -Format "o"
  Add-Content -Path $ControlLogPath -Value "[$stamp] Starting ProJED local test server from $ProjectRoot"

  $command = "set `"VITE_DATA_BACKEND=local-test`" && npm.cmd run dev:test >> `"$LogPath`" 2>&1"
  $process = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList @("/d", "/c", $command) `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -PassThru

  Set-Content -Path $PidPath -Value $process.Id

  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $listener = Get-Listener
    if ($listener -and (Test-AppReachable)) {
      Write-Host "STARTED $Url"
      Write-Host "listener_pid=$($listener.OwningProcess)"
      Write-Host "wrapper_pid=$($process.Id)"
      Write-Host "log=$LogPath"
      return
    }
  }

  Write-Host "FAILED_TO_START $Url"
  if (Test-Path $LogPath) {
    Get-Content $LogPath -Tail 80
  }
  exit 1
}

function Stop-Server {
  $listener = Get-Listener
  if ($listener -and -not (Test-ProcessOwned -ProcessId ([int]$listener.OwningProcess))) {
    Write-Host "PORT_OCCUPIED_UNOWNED $Url"
    Write-Host "listener_pid=$($listener.OwningProcess)"
    Write-Host "listener_command=$(Get-CommandLine -ProcessId ([int]$listener.OwningProcess))"
    exit 2
  }

  Get-CimInstance Win32_Process |
    Where-Object { $_.CommandLine -like "*local-test-server.ps1* watch*" -and $_.CommandLine -like "*$ProjectRoot*" } |
    ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }

  $watcherPid = Get-WatcherPid
  if ($watcherPid) {
    Stop-Process -Id $watcherPid -Force -ErrorAction SilentlyContinue
  }

  $listener = Get-Listener
  if ($listener) {
    Stop-Process -Id ([int]$listener.OwningProcess) -Force -ErrorAction SilentlyContinue
  }

  $wrapperPid = Get-WrapperPid
  if ($wrapperPid) {
    Stop-Process -Id $wrapperPid -Force -ErrorAction SilentlyContinue
  }

  Remove-Item $PidPath -Force -ErrorAction SilentlyContinue
  Remove-Item $WatchPidPath -Force -ErrorAction SilentlyContinue
  Write-Host "STOPPED $Url"
}

function Watch-Server {
  Ensure-StateRoot
  Set-Content -Path $WatchPidPath -Value $PID
  Add-Content -Path $WatchLogPath -Value "[$(Get-Date -Format "o")] Watcher started. Monitoring $Url"

  while ($true) {
    if (-not (Get-Listener)) {
      Add-Content -Path $WatchLogPath -Value "[$(Get-Date -Format "o")] Listener missing. Restarting server."
      Start-Server
    }

    Start-Sleep -Seconds 30
  }
}

function Start-Watcher {
  Ensure-StateRoot

  $watcherPid = Get-WatcherPid
  if ($watcherPid -and (Get-Process -Id $watcherPid -ErrorAction SilentlyContinue)) {
    Write-Host "WATCHER_RUNNING $Url"
    Write-Host "watcher_pid=$watcherPid"
    return
  }

  $watchCommand = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" watch >> `"$WatchProcessLogPath`" 2>&1"
  $process = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList @("/d", "/c", $watchCommand) `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -PassThru

  Set-Content -Path $WatchPidPath -Value $process.Id
  Write-Host "WATCHER_STARTED $Url"
  Write-Host "watcher_pid=$($process.Id)"
}

function Install-LoginTask {
  # A login trigger outlives a temporary checkout. Do not install from a linked worktree.
  if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot ".git") -PathType Container)) {
    throw "Install from a persistent primary checkout. For a temporary test use start without install."
  }
  Ensure-StateRoot

  $powershellPath = (Get-Command powershell.exe).Source
  $argument = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" watch"
  $action = New-ScheduledTaskAction -Execute $powershellPath -Argument $argument -WorkingDirectory $ProjectRoot
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Seconds 0)

  try {
    Register-ScheduledTask `
      -TaskName $TaskName `
      -Action $action `
      -Trigger $trigger `
      -Settings $settings `
      -Description "Keeps the ProJED Vite test server available at $Url after Windows sign-in." `
      -Force | Out-Null

    Write-Host "INSTALLED scheduled task: $TaskName"
  } catch {
    Write-Host "SCHEDULED_TASK_INSTALL_FAILED $($_.Exception.Message)"
    Install-StartupCommand
  }

  Start-Watcher
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $listener = Get-Listener
    if ($listener) {
      Write-Host "RUNNING $Url"
      Write-Host "listener_pid=$($listener.OwningProcess)"
      return
    }
  }

  Start-Server
}

function Install-StartupCommand {
  Ensure-StateRoot
  $escapedProjectRoot = $ProjectRoot.Replace("'", "''")
  $escapedCommandPath = $PSCommandPath.Replace("'", "''")
  $scriptContent = @"
Set-Location -LiteralPath '$escapedProjectRoot'
& '$escapedCommandPath' watch
"@
  Set-Content -Path $StartupScriptPath -Value $scriptContent -Encoding UTF8

  $commandContent = @"
@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$StartupScriptPath"
"@

  Set-Content -Path $StartupCommandPath -Value $commandContent -Encoding ASCII
  Write-Host "INSTALLED startup command: $StartupCommandPath"
  Write-Host "INSTALLED startup script: $StartupScriptPath"
}

function Uninstall-LoginTask {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item $StartupCommandPath -Force -ErrorAction SilentlyContinue
  Remove-Item $StartupScriptPath -Force -ErrorAction SilentlyContinue
  Write-Host "UNINSTALLED scheduled task: $TaskName"
  Write-Host "UNINSTALLED startup command: $StartupCommandPath"
  Write-Host "UNINSTALLED startup script: $StartupScriptPath"
}

switch ($Action) {
  "start" { Start-Server }
  "watch" { Watch-Server }
  "stop" { Stop-Server }
  "restart" {
    Stop-Server
    Start-Watcher
    Start-Server
  }
  "status" { Show-Status }
  "install" { Install-LoginTask }
  "uninstall" { Uninstall-LoginTask }
}
