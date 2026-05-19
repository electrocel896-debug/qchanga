$ErrorActionPreference = "Stop"
Set-Location "C:\Users\Esteban\OneDrive\Desktop\QChanga"
$env:PORT = "5055"
npm.cmd --prefix dev-server run dev
