param([string]$Name='local.snapshot.sqlite')
& (Join-Path $PSScriptRoot 'restore-local.ps1') -Name $Name
