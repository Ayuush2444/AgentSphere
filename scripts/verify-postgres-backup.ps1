$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$tag=[DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff')
$database="restore_$tag"
$export="/var/lib/postgresql/data/agentsphere-$tag.dump"
$backup="data/backups/agentsphere-$tag.dump"
New-Item -ItemType Directory -Force data/backups | Out-Null
docker compose exec -T postgres pg_dump -U agentsphere -d agentsphere -Fc -f $export
if($LASTEXITCODE){throw 'PostgreSQL backup failed.'}
docker compose cp "postgres:$export" $backup
if($LASTEXITCODE){throw 'PostgreSQL backup export failed.'}
docker compose exec -T postgres createdb -U agentsphere $database
if($LASTEXITCODE){throw 'Could not create the isolated restore database.'}
try {
  docker compose exec -T postgres pg_restore -U agentsphere -d $database --exit-on-error $export
  if($LASTEXITCODE){throw 'PostgreSQL restore failed.'}
  $query="SELECT count(*) FROM organizations WHERE name IN ('Atlas AI','Orbit AI','Signal AI')"
  $count=docker compose exec -T postgres psql -U agentsphere -d $database -A -t -v ON_ERROR_STOP=1 -c $query
  if($LASTEXITCODE -or $count -ne '3'){throw 'Restore did not contain the expected organizations.'}
  Write-Output "PostgreSQL snapshot restored into an isolated database. Core organizations recovered: $count"
} finally {
  docker compose exec -T postgres dropdb -U agentsphere $database | Out-Null
}
