$procs = Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" -ErrorAction SilentlyContinue
$stale = $procs | Where-Object { $_.CommandLine -match 'aquarium-shot|puppeteer' }
foreach ($p in $stale) {
  Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}
Write-Output ("stopped: " + @($stale).Count)
Start-Sleep -Milliseconds 800
$left = Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" -ErrorAction SilentlyContinue
Write-Output ("msedge left: " + @($left).Count)
