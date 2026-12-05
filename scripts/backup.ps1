param([string]$Name='local.snapshot.sqlite')
& (Join-Path $PSScriptRoot 'backup-local.ps1') -Name $Name
