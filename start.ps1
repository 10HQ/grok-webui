# Grok Code WebUI launcher
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Test-Health {
  try {
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:5200/api/health" -TimeoutSec 2
    return $r.ok -eq $true
  } catch {
    return $false
  }
}

# free port if dead process holds it
Get-NetTCPConnection -LocalPort 5200 -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.OwningProcess -gt 0) {
    $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
    if ($p) {
      Write-Host "Stopping old process $($p.Id) on 5200..."
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
}
Start-Sleep -Milliseconds 500

if (-not (Test-Path "web\dist\index.html")) {
  Write-Host "Building frontend..."
  npm run build -w web
}

Write-Host "Starting server on http://127.0.0.1:5200/"
$job = Start-Job -ScriptBlock {
  Set-Location $using:PSScriptRoot
  $env:PORT = "5200"
  npm run dev -w server 2>&1
}

# wait for ready
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Health) { $ok = $true; break }
  $st = Receive-Job $job -ErrorAction SilentlyContinue
  if ($st) { $st | ForEach-Object { Write-Host $_ } }
}

if ($ok) {
  Write-Host "OK — opening browser"
  Start-Process "http://127.0.0.1:5200/"
} else {
  Write-Host "FAILED to start. Job output:"
  Receive-Job $job
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  exit 1
}

Write-Host "Server running in background job. Keep this window open."
Write-Host "Press Ctrl+C to stop."
try {
  while ($true) {
    Start-Sleep -Seconds 5
    if (-not (Test-Health)) {
      Write-Host "Server died — restarting..."
      Remove-Job $job -Force -ErrorAction SilentlyContinue
      $job = Start-Job -ScriptBlock {
        Set-Location $using:PSScriptRoot
        $env:PORT = "5200"
        npm run dev -w server 2>&1
      }
    }
  }
} finally {
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
}
