$ErrorActionPreference='Stop'
& (Join-Path $PSScriptRoot 'test.ps1')
& (Join-Path $PSScriptRoot 'backup-local.ps1')
& (Join-Path $PSScriptRoot 'restore-local.ps1')
