param([string]$Name='local.snapshot.sqlite')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if ($Name -notmatch '^[a-zA-Z0-9._-]+\.sqlite$') { throw 'Use a simple filename ending in .sqlite.' }
New-Item -ItemType Directory -Force data\backups | Out-Null
.venv\Scripts\python.exe -c "import sqlite3,sys; source=sqlite3.connect('file:data/agentsphere.sqlite?mode=ro',uri=True); target=sqlite3.connect('data/backups/'+sys.argv[1]); source.backup(target); assert target.execute('pragma integrity_check').fetchone()==('ok',); print('Backup integrity confirmed')" $Name
if($LASTEXITCODE){throw 'Backup failed.'}
