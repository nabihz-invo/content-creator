# P8-T25: install (or -Remove) the 30-minute queue check on this Windows PC as a scheduled task.
# It runs as the current user while logged in, so Claude Code uses this user's sign-in.
#   powershell -ExecutionPolicy Bypass -File scripts/agent/install-schedule.ps1 [-Remove]
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'AIPHIN agent tick'
Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
if ($Remove) { Write-Host "removed '$name'"; exit 0 }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
New-Item -ItemType Directory -Force -Path (Join-Path $repo 'logs\agent') | Out-Null
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$repo\scripts\agent\tick.ps1`"" `
  -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes 30)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 3) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Checks the CRM request queue every 30 minutes; starts Claude only when there is work (P8-T25).' | Out-Null
Write-Host "installed '$name': every 30 minutes, logs in $repo\logs\agent\"
