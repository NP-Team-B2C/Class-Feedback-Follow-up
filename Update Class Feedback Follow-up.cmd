@echo off
rem Double-click to update Class Feedback Follow-up from GitHub, then click Reload in the extension.
rem The work is done by tools\update.ps1. This line ends the window's script right after it runs,
rem so the update can safely replace this file too.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\update.ps1" & exit /b
