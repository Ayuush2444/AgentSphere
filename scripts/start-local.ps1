param([switch]$Seed,[switch]$Verify,[switch]$LeaveRunning,[switch]$SetupOnly,[int]$WebPort=3000)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$root=(Get-Location).Path
New-Item -ItemType Directory -Force data,reports | Out-Null
$python=Join-Path $root '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) { throw 'Run scripts\setup-local.ps1 first.' }
function Start-LocalProcess {
  param($File,$Arguments,$Name,$Directory=$root)
  Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root "reports\$Name-out.log") -RedirectStandardError (Join-Path $root "reports\$Name-error.log")
}
function Wait-Endpoint([string]$Url) {
  for($i=0;$i -lt 40;$i++) {
    try { if((Invoke-WebRequest -Uri $Url -TimeoutSec 2 -UseBasicParsing).StatusCode -eq 200){ return } } catch {}
    Start-Sleep -Milliseconds 500
  }
  throw "Endpoint failed to become ready at $Url"
}
$env:NEXT_TELEMETRY_DISABLED='1'
$processes=@()
$retain=$false
try {
  $processes+=Start-LocalProcess $python '-m uvicorn processor.main:app --host 127.0.0.1 --port 18000' 'processor'
  Wait-Endpoint 'http://127.0.0.1:18000/health'
  $env:PROCESSOR_URL='http://127.0.0.1:18000'
  $env:PORT='14000'
  if($Verify){
    $tempDb=Join-Path $root ('data\test-'+[Guid]::NewGuid().ToString('N')+'.sqlite')
    $env:SQLITE_PATH=$tempDb
  }
  $processes+=Start-LocalProcess 'node.exe' 'backend/src/server.ts' 'api'
  Wait-Endpoint 'http://127.0.0.1:14000/readiness'
  if($Seed){ node backend/src/seed.ts | Tee-Object -FilePath reports\seed.log; if($LASTEXITCODE){throw 'Seed failed.'} }
  if($SetupOnly){ return }
  $env:API_URL='http://127.0.0.1:14000'
  $env:PLAYWRIGHT_BASE_URL="http://127.0.0.1:$WebPort"
  $processes+=Start-LocalProcess 'node.exe' "node_modules/next/dist/bin/next dev -H 127.0.0.1 -p $WebPort" 'web' (Join-Path $root 'frontend')
  Wait-Endpoint $env:PLAYWRIGHT_BASE_URL
  if($Verify){
    New-Item -ItemType Directory -Force .cache\playwright | Out-Null
    $env:TEMP=Join-Path $root '.cache\playwright'
    $env:TMP=$env:TEMP
    $env:EDGE_PATH='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
    if(!(Test-Path -LiteralPath $env:EDGE_PATH)){ Remove-Item Env:EDGE_PATH }
    Push-Location frontend
    try { node node_modules/@playwright/test/cli.js test 2>&1 | Tee-Object -FilePath ..\reports\playwright.log }
    finally { Pop-Location }
    if($LASTEXITCODE){throw 'Playwright verification failed.'}
  }
  Write-Output "AgentSphere is ready at $env:PLAYWRIGHT_BASE_URL/"
  if($LeaveRunning) {
    $processes | ForEach-Object { "$($_.Id),$($_.ProcessName),$($_.StartTime.ToUniversalTime().Ticks)" } | Set-Content data\local-processes.txt
    $retain=$true
  } elseif(!$Verify) {
    Write-Output 'Press Enter to stop the services.'
    [void](Read-Host)
  }
} finally {
  if(!$retain){ $processes | Where-Object { !$_.HasExited } | Stop-Process }
  if($tempDb){
    foreach($suffix in '','-wal','-shm'){
      $scratch=$tempDb+$suffix
      if(Test-Path -LiteralPath $scratch){Remove-Item -LiteralPath $scratch -ErrorAction SilentlyContinue}
    }
  }
}
