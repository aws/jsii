# Layer 1: two `cmd /d /s /c "diff-test ^"a^" ^"b^""` launched back to back by PowerShell (.NET Process.Start). No node parent, no yarn.
param([string]$Fx, [string]$Out, [string]$Leg, [string]$Mode = 'parallel', [int]$Trials = 500, [double]$MaxMinutes = 25, [int]$TimeoutSec = 20)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$bin = Join-Path $Fx 'node_modules\.bin'
Get-Content (Join-Path $bin 'diff-test.cmd') | Out-File (Join-Path $Out 'shim-diff-test.cmd.txt')
function New-Psi($pkg) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "$env:ComSpec"
  $psi.Arguments = '/d /s /c "diff-test ^"test/assembly.jsii^" ^".jsii^""'
  $psi.WorkingDirectory = Join-Path $Fx "packages\$pkg"
  $psi.UseShellExecute = $false
  $psi.EnvironmentVariables['PATH'] = "$bin;$env:PATH"
  $psi
}
$start = Get-Date; $done = 0; $hangs = 0; $res = Join-Path $Out 'results.jsonl'
for ($i = 1; $i -le $Trials -and ((Get-Date) - $start).TotalMinutes -lt $MaxMinutes; $i++) {
  $t0 = Get-Date
  $a = $null; $b = $null; $stuck = @()
  if ($Mode -eq 'serial') {
    $a = [System.Diagnostics.Process]::Start((New-Psi 'pkg-a'))
    if ($a.WaitForExit($TimeoutSec * 1000)) {
      $b = [System.Diagnostics.Process]::Start((New-Psi 'pkg-b'))
      if (-not $b.WaitForExit($TimeoutSec * 1000)) { $stuck += $b.Id }
    } else { $stuck += $a.Id }
  } else {
    $pa = New-Psi 'pkg-a'; $pb = New-Psi 'pkg-b'
    $a = [System.Diagnostics.Process]::Start($pa); $b = [System.Diagnostics.Process]::Start($pb)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    foreach ($p in @($a, $b)) {
      $ms = [Math]::Max(1, [int](($deadline - (Get-Date)).TotalMilliseconds))
      if (-not $p.WaitForExit($ms)) { $stuck += $p.Id }
    }
  }
  $done++
  $rec = [ordered]@{ trial = $i; ms = [int]((Get-Date) - $t0).TotalMilliseconds; hung = ($stuck.Count -gt 0); stuck = $stuck }
  ($rec | ConvertTo-Json -Compress) | Add-Content $res
  if ($stuck.Count -gt 0) {
    $hangs++
    Write-Host "::group::HANG trial $i leg $Leg stuck pids $($stuck -join ',')"
    & (Join-Path $PSScriptRoot 'snapshot.ps1') -Pids $stuck -Out (Join-Path $Out "snapshot-trial$i.txt")
    Write-Host '::endgroup::'
    foreach ($id in $stuck) { & taskkill /PID $id /T /F | Out-Null }
  }
  if ($i % 50 -eq 0) { Write-Host "leg $Leg trials=$done hangs=$hangs" }
}
Write-Host "RESULT leg=$Leg layer=1 mode=$Mode trials=$done hangs=$hangs minutes=$([int]((Get-Date) - $start).TotalMinutes)"
@{ leg = $Leg; layer = 1; mode = $Mode; trials = $done; hangs = $hangs } | ConvertTo-Json -Compress | Out-File (Join-Path $Out 'summary.json')
