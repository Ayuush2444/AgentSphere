$ErrorActionPreference='Stop'
foreach($runtime in 'python','node','npm.cmd'){
  if(!(Get-Command $runtime -ErrorAction SilentlyContinue)){throw "$runtime is required."}
}
& (Join-Path $PSScriptRoot 'setup-local.ps1')
& (Join-Path $PSScriptRoot 'start-local.ps1') -Seed -SetupOnly
