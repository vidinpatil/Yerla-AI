$ErrorActionPreference = "Stop"

$workspaceRoot = Split-Path -Parent $PSScriptRoot
$healthUrl = "http://127.0.0.1:3000/api/health"
$appUrl = "http://localhost:3000"
$logPath = Join-Path $workspaceRoot "server-restart.out.log"

function Test-YerlaHealth {
  try {
    $null = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
    return $true
  } catch {
    return $false
  }
}

if (-not (Test-YerlaHealth)) {
  Write-Host "Starting Yerla..."
  Start-Process powershell -ArgumentList @(
    "-NoProfile",
    "-Command",
    "Set-Location '$workspaceRoot'; npm run start *> '$logPath'"
  ) -WindowStyle Hidden

  $started = $false
  for ($attempt = 0; $attempt -lt 90; $attempt++) {
    Start-Sleep -Seconds 1
    if (Test-YerlaHealth) {
      $started = $true
      break
    }
  }

  if (-not $started) {
    throw "Yerla did not become ready on http://localhost:3000."
  }
} else {
  Write-Host "Yerla already running."
}

Write-Host "Opening Yerla..."
Start-Process $appUrl
