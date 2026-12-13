$procs = Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" -ErrorAction SilentlyContinue
Write-Output ("total msedge: " + @($procs).Count)
$stale = $procs | Where-Object { $_.CommandLine -match 'aquarium-shot|puppeteer' }
Write-Output ("headless pump: " + @($stale).Count)
$os = Get-CimInstance Win32_OperatingSystem
Write-Output ("free MB: " + [math]::Round($os.FreePhysicalMemory / 1024))
Write-Output ("total MB: " + [math]::Round($os.TotalVisibleMemorySize / 1024))
