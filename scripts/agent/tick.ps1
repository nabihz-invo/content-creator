# P8-T25: the queue check on Windows (Task Scheduler runs it every 30 minutes; see install-schedule.ps1).
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')
$node = if ($env:NODE_BIN) { $env:NODE_BIN } else { (Get-Command node).Source }
& $node --env-file=workers/.env scripts/agent/tick.mjs @args
exit $LASTEXITCODE
