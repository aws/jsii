# DEBUG ONLY (do not merge). Detached watchdog started by scripts/debug-windows-test.js.
#
# Every minute it appends a compact process list to progress.log. It triggers when there has been no
# test output for -IdleMinutes, or when the tests ran longer than -MaxMinutes. On trigger it writes a
# full process dump to hang-dump.txt, writes the file "triggered", and kills the test processes so the
# step ends and the job can print the evidence.
param(
  [Parameter(Mandatory)] [string] $Dir,
  [int] $IdleMinutes = 10,
  [int] $MaxMinutes = 45,
  [Parameter(Mandatory)] [string] $StartIso,
  [Parameter(Mandatory)] [int] $KeepPid
)
$ErrorActionPreference = 'Continue'
$start = [datetime]::Parse($StartIso).ToLocalTime()
$wdStart = Get-Date
$outLog = Join-Path $Dir 'test-output.log'
$progress = Join-Path $Dir 'progress.log'
$dump = Join-Path $Dir 'hang-dump.txt'
$self = $PID

function Get-Procs { Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne 0 } }

function Write-Tree($procs, $cpu1, $cpu2) {
  $byParent = $procs | Group-Object ParentProcessId -AsHashTable -AsString
  $ids = @{}; $procs | ForEach-Object { $ids[[int]$_.ProcessId] = $true }
  function Walk($p, $depth) {
    $c = $cpu2[[int]$p.ProcessId]; $d = ''
    if ($c -ne $null -and $cpu1.ContainsKey([int]$p.ProcessId)) { $d = ('{0:N2}' -f ($c - $cpu1[[int]$p.ProcessId])) }
    "{0}{1} pid={2} ppid={3} created={4:HH:mm:ss} cpu_s={5} cpu_delta_10s={6} handles={7} ws_mb={8}`n{0}    cmd: {9}" -f
      ('  ' * $depth), $p.Name, $p.ProcessId, $p.ParentProcessId, $p.CreationDate, ('{0:N1}' -f $c), $d,
      $p.HandleCount, [int]($p.WorkingSetSize / 1MB), $p.CommandLine
    foreach ($k in @($byParent["$($p.ProcessId)"])) { if ($k) { Walk $k ($depth + 1) } }
  }
  # roots: processes whose parent is not alive (orphans show up as their own roots)
  $procs | Where-Object { -not $ids.ContainsKey([int]$_.ParentProcessId) } | Sort-Object CreationDate | ForEach-Object { Walk $_ 0 }
}

function Get-Cpu {
  $h = @{}
  Get-Process | ForEach-Object { try { $h[[int]$_.Id] = $_.TotalProcessorTime.TotalSeconds } catch {} }
  $h
}

function Save-Dump($reason) {
  "=== HANG DUMP ===`nreason: $reason`nnow: $(Get-Date -Format o)`ntests started: $($start.ToString('o'))`nlast test output: $((Get-Item $outLog).LastWriteTime.ToString('o'))`n" | Set-Content $dump
  "=== last 40 lines of test output ===" | Add-Content $dump
  Get-Content $outLog -Tail 40 | Add-Content $dump
  $cpu1 = Get-Cpu; Start-Sleep -Seconds 10; $cpu2 = Get-Cpu
  $procs = Get-Procs
  "`n=== process tree (orphans are roots; cpu_delta_10s is CPU seconds used in a 10 s window) ===" | Add-Content $dump
  Write-Tree $procs $cpu1 $cpu2 | Add-Content $dump
  "`n=== netstat -ano ===" | Add-Content $dump
  netstat -ano | Add-Content $dump
  "`n=== Sysinternals handle64 (File and Process handles, best effort) ===" | Add-Content $dump
  try {
    $h = Join-Path $Dir 'handle64.exe'
    Invoke-WebRequest -Uri 'https://live.sysinternals.com/handle64.exe' -OutFile $h -TimeoutSec 30
    $names = 'node', 'yarn', 'java', 'dotnet', 'python', 'python3', 'go', 'cmd', 'conhost', 'pwsh'
    foreach ($p in ($procs | Where-Object { $names -contains ($_.Name -replace '\.exe$', '') -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid })) {
      "--- $($p.Name) pid=$($p.ProcessId)" | Add-Content $dump
      & $h -accepteula -nobanner -p $p.ProcessId 2>&1 | Where-Object { $_ -match '\sFile\s|\sProcess\s' } | Where-Object { $_ -notmatch 'node_modules|\\Windows\\|\\Device\\(CNG|KsecDD|DeviceApi)|\\Program Files' } | Select-Object -First 60 | Add-Content $dump
    }
  } catch { "handle64 unavailable: $_" | Add-Content $dump }
}

while ($true) {
  Start-Sleep -Seconds 60
  $now = Get-Date
  $procs = Get-Procs | Where-Object { $_.CreationDate -ge $start -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid }
  "{0:HH:mm:ss} up={1:N0}min idle={2:N1}min procs={3}: {4}" -f $now, ($now - $start).TotalMinutes, ($now - (Get-Item $outLog).LastWriteTime).TotalMinutes, @($procs).Count,
    (($procs | Where-Object { $_.Name -notmatch 'conhost|pwsh' } | ForEach-Object { "$($_.Name -replace '\.exe$','')#$($_.ProcessId)<$($_.ParentProcessId)" }) -join ' ') | Add-Content $progress
  if (Test-Path (Join-Path $Dir 'done')) { break }
  $idle = ($now - (Get-Item $outLog).LastWriteTime).TotalMinutes
  $up = ($now - $start).TotalMinutes
  $reason = $null
  if ($idle -ge $IdleMinutes) { $reason = "no test output for $([int]$idle) min" }
  elseif ($up -ge $MaxMinutes) { $reason = "tests ran for $([int]$up) min" }
  if ($reason) {
    Save-Dump $reason
    'triggered' | Set-Content (Join-Path $Dir 'triggered')
    $kill = 'node', 'yarn', 'java', 'dotnet', 'python', 'python3', 'go', 'cmd', 'git', 'MSBuild', 'VBCSCompiler'
    Get-Procs | Where-Object { $_.CreationDate -ge $start -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid -and ($kill -contains ($_.Name -replace '\.exe$', '')) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    break
  }
}
