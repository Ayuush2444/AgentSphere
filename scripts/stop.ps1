$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!(Test-Path data\local-processes.txt)) { return }
Get-Content data\local-processes.txt | ForEach-Object {
    $projectPid,$processName,$startTicks = $_ -split ','
    if($projectPid -notmatch '^\d+$' -or !$startTicks) { return }
    $target=Get-Process -Id $projectPid -ErrorAction SilentlyContinue
    if($target -and $target.ProcessName -eq $processName -and $target.StartTime.ToUniversalTime().Ticks.ToString() -eq $startTicks) {
        Stop-Process -InputObject $target
    }
}
Remove-Item -LiteralPath data\local-processes.txt
