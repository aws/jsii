# DEBUG ONLY (do not merge). Detached watchdog, started by the "DEBUG: Start watchdog" workflow step.
#
# Every minute it appends a compact process list to progress.log. It triggers when a `diff-test` cmd.exe
# is still alive -StuckMinutes after it started (diff-test normally ends in about 1 s), when there has been
# no test output for -IdleMinutes, or when the tests ran longer than -MaxMinutes. For a stuck diff-test
# cmd.exe it also saves thread states, all its handles, its parent's handles and a full memory dump
# (procdump -ma, stuck-cmd-<pid>.dmp, in the artifact). On trigger it writes a
# full process dump to hang-dump.txt, writes the file "triggered", and kills the test processes so the
# step ends and the job can print the evidence.
param(
  [Parameter(Mandatory)] [string] $Dir,
  [int] $IdleMinutes = 10,
  [int] $MaxMinutes = 45,
  [int] $StuckMinutes = 3,
  [int] $KeepPid = 0
)
$ErrorActionPreference = 'Continue'
Start-Transcript -Path (Join-Path $Dir 'watchdog-transcript.txt') -Append | Out-Null
"watchdog started, pid $PID"
$start = Get-Date
$outLog = Join-Path $Dir 'test-output.log'
$progress = Join-Path $Dir 'progress.log'
$dump = Join-Path $Dir 'hang-dump.txt'
$self = $PID

# Download the Sysinternals tools up front, so a dump does not wait on the network.
$handleExe = Join-Path $Dir 'handle64.exe'
$procdumpExe = Join-Path $Dir 'procdump64.exe'
foreach ($t in @(@('handle64.exe', $handleExe), @('procdump64.exe', $procdumpExe))) {
  try { Invoke-WebRequest -Uri "https://live.sysinternals.com/$($t[0])" -OutFile $t[1] -TimeoutSec 60 }
  catch { "$(Get-Date -Format HH:mm:ss) download of $($t[0]) failed: $_" | Add-Content (Join-Path $Dir 'progress.log') }
}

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

function Write-Threads($procId) {
  try {
    (Get-Process -Id $procId -ErrorAction Stop).Threads | ForEach-Object {
      $w = ''; if ("$($_.ThreadState)" -eq 'Wait') { $w = "$($_.WaitReason)" }
      "  tid={0} state={1} wait_reason={2} start=0x{3:X} cpu_s={4:N2} started={5:HH:mm:ss}" -f $_.Id, $_.ThreadState, $w, [int64]$_.StartAddress, $_.TotalProcessorTime.TotalSeconds, $_.StartTime
    }
  } catch { "  Get-Process threads failed: $_" }
  "  Win32_Thread:"
  Get-CimInstance Win32_Thread -Filter "ProcessHandle='$procId'" | ForEach-Object {
    "  tid={0} ThreadState={1} ThreadWaitReason={2} Priority={3} KernelModeTime={4} UserModeTime={5}" -f $_.Handle, $_.ThreadState, $_.ThreadWaitReason, $_.Priority, $_.KernelModeTime, $_.UserModeTime
  }
}

function Write-Handles($procId) {
  if (Test-Path $handleExe) { & $handleExe -accepteula -nobanner -a -p $procId 2>&1 } else { '  handle64 not available' }
}

function Save-Stuck($stuck, $procs) {
  foreach ($c in $stuck) {
    $procId = [int]$c.ProcessId
    $parent = $procs | Where-Object { $_.ProcessId -eq $c.ParentProcessId }
    $kids = @($procs | Where-Object { $_.ParentProcessId -eq $procId })
    "`n=== STUCK diff-test cmd.exe pid=$procId ppid=$($c.ParentProcessId) created=$($c.CreationDate.ToString('o')) ===" | Add-Content $dump
    "cmd: $($c.CommandLine)" | Add-Content $dump
    "children: $(if ($kids.Count) { ($kids | ForEach-Object { "$($_.Name)#$($_.ProcessId) $($_.CommandLine)" }) -join '; ' } else { 'none' })" | Add-Content $dump
    "parent: $($parent.Name)#$($parent.ProcessId) created=$($parent.CreationDate.ToString('o')) cmd: $($parent.CommandLine)" | Add-Content $dump
    "`n--- (1) threads of stuck cmd.exe pid=$procId" | Add-Content $dump
    Write-Threads $procId | Add-Content $dump
    "`n--- (3) all handles of stuck cmd.exe pid=$procId (handle64 -a)" | Add-Content $dump
    Write-Handles $procId | Add-Content $dump
    if ($parent) {
      "`n--- (4) parent pid=$($parent.ProcessId) pipe handles (\Device\NamedPipe and Pipe entries); compare names with the cmd.exe handles above" | Add-Content $dump
      Write-Handles $parent.ProcessId | Where-Object { $_ -match 'NamedPipe|Pipe|\sFile\s.*\\Device\\(Afd|ConDrv)' } | Add-Content $dump
      "`n--- parent pid=$($parent.ProcessId) threads" | Add-Content $dump
      Write-Threads $parent.ProcessId | Add-Content $dump
      "`n--- parent pid=$($parent.ProcessId) all handles (handle64 -a)" | Add-Content $dump
      Write-Handles $parent.ProcessId | Add-Content $dump
    }
    "`n--- (2) procdump -ma pid=$procId" | Add-Content $dump
    if (Test-Path $procdumpExe) {
      & $procdumpExe -accepteula -nobanner -ma $procId (Join-Path $Dir "stuck-cmd-$procId.dmp") 2>&1 | Add-Content $dump
    } else { 'procdump not available' | Add-Content $dump }
  }
}

function Save-Dump($reason, $stuck) {
  "=== HANG DUMP ===`nreason: $reason`nnow: $(Get-Date -Format o)`ntests started: $($start.ToString('o'))`nlast test output: $((Get-Item $outLog).LastWriteTime.ToString('o'))`n" | Set-Content $dump
  "=== last 40 lines of test output ===" | Add-Content $dump
  Get-Content $outLog -Tail 40 | Add-Content $dump
  $procs = Get-Procs
  if ($stuck) { Save-Stuck $stuck $procs }
  $cpu1 = Get-Cpu; Start-Sleep -Seconds 10; $cpu2 = Get-Cpu
  $procs = Get-Procs
  "`n=== process tree (orphans are roots; cpu_delta_10s is CPU seconds used in a 10 s window) ===" | Add-Content $dump
  Write-Tree $procs $cpu1 $cpu2 | Add-Content $dump
  "`n=== netstat -ano ===" | Add-Content $dump
  netstat -ano | Add-Content $dump
  "`n=== Sysinternals handle64 (File and Process handles, best effort) ===" | Add-Content $dump
  try {
    $h = $handleExe
    $names = 'node', 'yarn', 'java', 'dotnet', 'python', 'python3', 'go', 'cmd', 'conhost', 'pwsh'
    foreach ($p in ($procs | Where-Object { $names -contains ($_.Name -replace '\.exe$', '') -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid })) {
      "--- $($p.Name) pid=$($p.ProcessId)" | Add-Content $dump
      & $h -accepteula -nobanner -p $p.ProcessId 2>&1 | Where-Object { $_ -match '\sFile\s|\sProcess\s' } | Where-Object { $_ -notmatch 'node_modules|\\Windows\\|\\Device\\(CNG|KsecDD|DeviceApi)|\\Program Files' } | Select-Object -First 60 | Add-Content $dump
    }
  } catch { "handle64 unavailable: $_" | Add-Content $dump }
}

$tick = 0
while ($true) {
  Start-Sleep -Seconds 15
  $tick++
  $now = Get-Date
  $all = Get-Procs
  $stuck = @($all | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -match 'diff-test' -and $_.CreationDate -ge $start -and ($now - $_.CreationDate).TotalMinutes -ge $StuckMinutes })
  if (Test-Path (Join-Path $Dir 'done')) { break }
  if (-not $stuck.Count -and ($tick % 4) -ne 0) { continue }
  $procs = $all | Where-Object { $_.CreationDate -ge $start -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid }
  "{0:HH:mm:ss} up={1:N0}min idle={2:N1}min procs={3}: {4}" -f $now, ($now - $start).TotalMinutes, ($now - (Get-Item $outLog).LastWriteTime).TotalMinutes, @($procs).Count,
    (($procs | Where-Object { $_.Name -notmatch 'conhost|pwsh' } | ForEach-Object { "$($_.Name -replace '\.exe$','')#$($_.ProcessId)<$($_.ParentProcessId)" }) -join ' ') | Add-Content $progress
  if (Test-Path (Join-Path $Dir 'done')) { break }
  $idle = ($now - (Get-Item $outLog).LastWriteTime).TotalMinutes
  $up = ($now - $start).TotalMinutes
  $reason = $null
  if ($stuck.Count) { $reason = "diff-test cmd.exe still alive $StuckMinutes+ min after start: pid(s) $(($stuck | ForEach-Object { $_.ProcessId }) -join ',')" }
  elseif ($idle -ge $IdleMinutes) { $reason = "no test output for $([int]$idle) min" }
  elseif ($up -ge $MaxMinutes) { $reason = "tests ran for $([int]$up) min" }
  if ($reason) {
    Save-Dump $reason $stuck
    'triggered' | Set-Content (Join-Path $Dir 'triggered')
    $kill = 'node', 'yarn', 'java', 'dotnet', 'python', 'python3', 'go', 'cmd', 'git', 'MSBuild', 'VBCSCompiler'
    Get-Procs | Where-Object { $_.CreationDate -ge $start -and $_.ProcessId -ne $self -and $_.ProcessId -ne $KeepPid -and ($kill -contains ($_.Name -replace '\.exe$', '')) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    break
  }
}
