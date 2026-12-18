# Prints every process, the tree under the given root pids, and thread wait reasons of leaf processes.
param([int[]]$Pids, [string]$Out)
$ErrorActionPreference = 'Continue'
$all = @(Get-CimInstance Win32_Process)
$by = @{}; foreach ($p in $all) { $by[[int]$p.ProcessId] = $p }
$kids = @{}; foreach ($p in $all) { $k = [int]$p.ParentProcessId; if (-not $kids.ContainsKey($k)) { $kids[$k] = @() }; if ($k -ne [int]$p.ProcessId) { $kids[$k] += $p } }
$sb = New-Object System.Text.StringBuilder
function Say($s) { [void]$sb.AppendLine($s) }
Say "snapshot at $((Get-Date).ToUniversalTime().ToString('o'))  roots: $($Pids -join ',')"
Say "--- tree under roots (pid <- ppid name created children conhost cmdline)"
$seen = @{}
function Walk($id, $depth) {
  if ($seen.ContainsKey($id) -or $depth -gt 12) { return }; $seen[$id] = $true
  $p = $by[$id]; if (-not $p) { Say (('  ' * $depth) + "pid $id (not in table)"); return }
  $c = @($kids[$id]); $ch = @($c | Where-Object { $_.Name -eq 'conhost.exe' }).Count
  Say (('  ' * $depth) + "$($p.ProcessId) <- $($p.ParentProcessId) $($p.Name) $($p.CreationDate.ToUniversalTime().ToString('HH:mm:ss.fff')) children=$($c.Count) conhost=$ch  $($p.CommandLine)")
  foreach ($x in $c) { Walk ([int]$x.ProcessId) ($depth + 1) }
}
foreach ($r in $Pids) { Walk $r 0 }
Say "--- thread states of leaf processes under roots"
$seenL = @{}
function Leaves($id) { if ($seenL.ContainsKey($id)) { return }; $seenL[$id] = $true; $c = @($kids[$id] | Where-Object { $_.Name -ne 'conhost.exe' }); if ($c.Count -eq 0) { $id } else { foreach ($x in $c) { Leaves ([int]$x.ProcessId) } } }
foreach ($r in $Pids) { foreach ($l in @(Leaves $r)) {
  $p = $by[[int]$l]; if (-not $p) { continue }
  Say "leaf $l $($p.Name) handles=$($p.HandleCount) threads=$($p.ThreadCount)"
  try { (Get-Process -Id $l -ErrorAction Stop).Threads | ForEach-Object { Say "  tid $($_.Id) state=$($_.ThreadState) wait=$($_.WaitReason) cpu=$($_.TotalProcessorTime)" } } catch { Say "  threads: $_" }
} }
Say "--- all processes (pid <- ppid name created cmdline)"
foreach ($p in ($all | Sort-Object ProcessId)) { Say "$($p.ProcessId) <- $($p.ParentProcessId) $($p.Name) $($p.CreationDate.ToUniversalTime().ToString('HH:mm:ss.fff')) $($p.CommandLine)" }
$sb.ToString() | Out-File -Encoding utf8 $Out
Write-Host $sb.ToString()
