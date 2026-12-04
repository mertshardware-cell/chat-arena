@echo off
rem Chat-Arena starten (Server unsichtbar im Hintergrund + eigenes Fenster).
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0start.ps1"
