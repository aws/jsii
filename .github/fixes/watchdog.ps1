# DO NOT MERGE. Fails a leg early when a diff-test task has run for more than 3 minutes.
# A clean diff-test takes well under a second. The hung ones stay alive for hours.
param([string]$Dir, [int]$LimitSec = 180)
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$log = Join-Path $Dir 'watchdog.log'
$seen = @{}
"start $(Get-Date -Format o)" | Out-File $log -Append
while ($true) {
  Start-Sleep -Seconds 5
  try {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CreationDate, CommandLine
    $diff = $all | Where-Object { $_.CommandLine -match 'diff-test' -and $_.Name -match '^(cmd|node)\.exe$' -and $_.CommandLine -notmatch 'watchdog' }
    foreach ($p in $diff) {
      if (-not $seen.ContainsKey($p.ProcessId)) { $seen[$p.ProcessId] = $p.CreationDate; "seen pid=$($p.ProcessId) $($p.Name) $($p.CommandLine)" | Out-File $log -Append }
      $age = ((Get-Date) - $p.CreationDate).TotalSeconds
      if ($age -gt $LimitSec) {
        "HANG pid=$($p.ProcessId) age=$([int]$age)s $(Get-Date -Format o)" | Out-File $log -Append
        $all | Sort-Object CreationDate | Format-Table ProcessId, ParentProcessId, Name, CreationDate, CommandLine -AutoSize -Wrap | Out-String -Width 400 | Out-File (Join-Path $Dir 'hang-dump.txt')
        'hang' | Out-File (Join-Path $Dir 'hang.flag')
        # kill only the node trees (yarn/nx/diff-test) so the Test step ends; leave conhost and the runner's pwsh alone
        Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        exit 0
      }
    }
  } catch { "error $_" | Out-File $log -Append }
}
