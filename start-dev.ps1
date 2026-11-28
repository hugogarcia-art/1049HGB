$ErrorActionPreference = "Stop"
$root = "C:\Users\JHOVANA\Desktop\ReenWhats"

Write-Host "Iniciando Backend (NestJS API) en puerto 4000..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; npm run dev -w @sr/api" -WindowStyle Normal

Start-Sleep -Seconds 3

Write-Host "Iniciando Frontend (Next.js) en puerto 3000..." -ForegroundColor Magenta
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; npm run dev -w @sr/web" -WindowStyle Normal

Write-Host "Ambos servicios iniciados." -ForegroundColor Green
Write-Host "  Frontend: http://localhost:3000" -ForegroundColor Green
Write-Host "  Backend:  http://localhost:4000/api" -ForegroundColor Green
