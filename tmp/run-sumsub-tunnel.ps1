$ErrorActionPreference = "Continue"
Set-Location "C:\Users\Esteban\OneDrive\Desktop\QChanga"
$logPath = "tmp\sumsub-dev\persistent-tunnel.combined.log"
New-Item -ItemType Directory -Force -Path "tmp\sumsub-dev" | Out-Null
ssh.exe -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:127.0.0.1:5055 nokey@localhost.run *> $logPath
