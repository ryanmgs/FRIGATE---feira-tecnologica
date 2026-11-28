
@echo off
title Inicializador FRIGATE
cd /d "%~dp0"

echo =====================================
echo          INICIANDO FRIGATE
echo =====================================

where ollama >nul 2>&1

if errorlevel 1 (
    echo ERRO: Ollama nao encontrado no PATH.
    pause
    exit /b 1
)

echo.
echo Verificando Ollama...

powershell -NoProfile -Command "try { Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"

if errorlevel 1 (
    echo Iniciando Ollama...
    start "Ollama" cmd /k "ollama serve"
)

echo Aguardando Ollama...

for /l %%i in (1,1,20) do (
    powershell -NoProfile -Command "try { Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"

    if not errorlevel 1 goto ollama_ok

    timeout /t 1 /nobreak >nul
)

echo ERRO: Ollama nao respondeu.
pause
exit /b 1

:ollama_ok

echo Ollama funcionando!

echo.
echo Iniciando servidor FRIGATE...

start "FRIGATE Backend" /D "%~dp0" cmd /k "node server/index.mjs"

timeout /t 2 /nobreak >nul

echo Iniciando interface FRIGATE...

start "FRIGATE Frontend" /D "%~dp0" cmd /k "npm run dev"

echo.
echo FRIGATE iniciado!
echo Consulte o terminal do frontend para obter o endereco.
pause
