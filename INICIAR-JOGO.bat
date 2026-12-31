@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
    py -3 start-server.py
    goto fim
)
where python >nul 2>nul
if not errorlevel 1 (
    python start-server.py
    goto fim
)
echo Python 3 nao encontrado. Instale Python 3 ou use uma hospedagem HTTPS.
echo Leia README.md. Abrir index.html diretamente mostra apenas a interface local.
:fim
pause
endlocal
