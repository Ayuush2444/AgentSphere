$ErrorActionPreference='Stop'
& (Join-Path $PSScriptRoot 'check-local.ps1')
& (Join-Path $PSScriptRoot 'start-local.ps1') -Verify
