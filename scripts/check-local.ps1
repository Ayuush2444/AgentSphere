$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force reports | Out-Null
$env:NEXT_TELEMETRY_DISABLED='1'
Push-Location backend
try { & .\node_modules\.bin\tsc.cmd --noEmit --module nodenext --allowImportingTsExtensions --skipLibCheck src/server.ts src/worker.ts 2>&1 | Tee-Object -FilePath ..\reports\backend-typecheck.log }
finally { Pop-Location }
if($LASTEXITCODE){throw 'Backend type checking failed.'}
node --experimental-test-coverage --test backend/test/api.test.ts 2>&1 | Tee-Object -FilePath reports\backend-tests.log
if($LASTEXITCODE){throw 'Backend tests failed.'}
.venv\Scripts\python.exe -m pytest processor -q 2>&1 | Tee-Object -FilePath reports\processor-tests.log
if($LASTEXITCODE){throw 'Processor tests failed.'}
.venv\Scripts\python.exe -m processor.evaluate | Tee-Object -FilePath reports\prompt-evaluations.json
if($LASTEXITCODE){throw 'Prompt evaluations failed.'}
Push-Location frontend
try { node node_modules/vitest/vitest.mjs run 2>&1 | Tee-Object -FilePath ..\reports\frontend-tests.log }
finally { Pop-Location }
if($LASTEXITCODE){throw 'Frontend component tests failed.'}
npm.cmd --prefix frontend run build 2>&1 | Tee-Object -FilePath reports\frontend-build.log
if($LASTEXITCODE){throw 'Frontend build failed.'}
