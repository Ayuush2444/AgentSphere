$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if(Test-Path .env){throw '.env already exists.'}
function New-Key {
  $bytes=[byte[]]::new(32)
  [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  [Convert]::ToHexString($bytes).ToLowerInvariant()
}
@("POSTGRES_PASSWORD=$(New-Key)","SESSION_SECRET=$(New-Key)","STORAGE_SECRET=$(New-Key)","OPENAI_API_KEY=") | Set-Content -LiteralPath .env
