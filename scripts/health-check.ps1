$ErrorActionPreference='Stop'
foreach($url in 'http://127.0.0.1:18000/health','http://127.0.0.1:14000/readiness','http://127.0.0.1:3000/'){
  $result=Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
  Write-Output "$($result.StatusCode) $url"
}
