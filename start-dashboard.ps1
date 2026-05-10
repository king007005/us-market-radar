$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = "C:\Program Files\nodejs\node.exe"
$log = Join-Path $root "server.log"

Set-Location $root
Start-Process -FilePath $node -ArgumentList "server.js" -WorkingDirectory $root -WindowStyle Hidden
Start-Sleep -Seconds 1
Start-Process "http://localhost:4287/"
"美股资讯雷达已启动：http://localhost:4287/" | Out-File -FilePath $log -Encoding utf8 -Append
