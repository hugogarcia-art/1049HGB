@echo off
cd /d C:\Users\JHOVANA\Desktop\ReenWhats

echo Iniciando Backend (NestJS API) en puerto 4000...
start "Backend" cmd /k "npm run dev -w @sr/api"

timeout /t 5 >nul

echo Iniciando Frontend (Next.js) en puerto 3000...
start "Frontend" cmd /k "npm run dev -w @sr/web"

echo.
echo Ambos servicios iniciados.
echo   Frontend: http://localhost:3000
echo   Backend:  http://localhost:4000/api
