param([string]$Name='local.snapshot.sqlite')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if ($Name -notmatch '^[a-zA-Z0-9._-]+\.sqlite$') { throw 'Use a simple filename ending in .sqlite.' }
.venv\Scripts\python.exe -c "import sqlite3,sys; source=sqlite3.connect('file:data/backups/'+sys.argv[1]+'?mode=ro',uri=True); target=sqlite3.connect('file:data/restored.sqlite?mode=rwc',uri=True); source.backup(target); assert target.execute('pragma integrity_check').fetchone()==('ok',); print('Isolated restore verified:',target.execute('select count(*) from organizations').fetchone()[0],'organizations')" $Name
if($LASTEXITCODE){throw 'Restore failed.'}
