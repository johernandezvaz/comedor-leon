@echo off
rem Inicia el servidor del comedor. Lo ejecuta el Programador de tareas al arrancar Windows (ver DEPLOY.md).
cd /d "%~dp0"
if not exist logs mkdir logs
".venv\Scripts\python.exe" -m app.serve >> "logs\servidor.log" 2>&1
