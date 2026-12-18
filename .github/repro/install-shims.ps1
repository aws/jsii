# Writes two shim dirs. bin = real CI shape (`@"<abs>\diff-test.bin"  %*`, no node, file extension .bin has no handler).
# js = control (`@node "%~dp0\x.js" %*`). For layers 3-5 with -Shim bin, the bin shape replaces yarn's generated node_modules\.bin\diff-test.cmd.
param([string]$Root, [string]$Tool, [string]$Out, [string]$Shim)
$bin = Join-Path $Out 'shims-bin'; $js = Join-Path $Out 'shims-js'
New-Item -ItemType Directory -Force $bin, $js | Out-Null
Set-Content -Encoding ascii (Join-Path $bin 'diff-test.cmd') "@`"$Tool`"  %*"
Copy-Item $Tool (Join-Path $js 'x.js')
Set-Content -Encoding ascii (Join-Path $js 'diff-test.cmd') '@node "%~dp0\x.js" %*'
Copy-Item "$Root\node_modules\.bin\diff-test.cmd" (Join-Path $Out 'yarn-generated-diff-test.cmd')
if ($Shim -eq 'bin') { Copy-Item (Join-Path $bin 'diff-test.cmd') "$Root\node_modules\.bin\diff-test.cmd" -Force }
Write-Host "---- shim now in .bin ($Shim)"; Get-Content "$Root\node_modules\.bin\diff-test.cmd"
