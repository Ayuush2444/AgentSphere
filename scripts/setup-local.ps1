$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force .cache | Out-Null
$env:PIP_CACHE_DIR="$PWD\.cache\pip"
$env:SCARF_ANALYTICS='false'
$env:NEXT_TELEMETRY_DISABLED='1'
python -m venv .venv
if($LASTEXITCODE){throw 'Virtual environment creation failed.'}
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if($LASTEXITCODE){throw 'Python dependency installation failed.'}
foreach($project in 'backend','frontend'){
  npm.cmd --prefix $project ci --cache "$PWD\.cache\npm" --no-audit --no-fund
  if($LASTEXITCODE){throw "Dependency installation failed for $project."}
}
