# Chat-Uebersicht beim Windows-Start automatisch oeffnen (Verknuepfung im Autostart-Ordner des Benutzers).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File autostart-einrichten.ps1            (einrichten)
#   ... -Entfernen                                                                          (wieder entfernen)
#   ... -Desktop                     (Verknuepfung stattdessen auf dem Desktop; mit -Entfernen dort loeschen)
#
# Die Verknuepfung startet start.ps1 versteckt (kein Konsolenfenster); start.ps1 startet den Server, falls
# er nicht schon laeuft, und oeffnet das Fenster.
# Nur ASCII im Quelltext (PS 5.1 liest .ps1 ohne BOM als 1252).
param([switch]$Entfernen, [switch]$Desktop)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ordner = if ($Desktop) { [Environment]::GetFolderPath('Desktop') } else { [Environment]::GetFolderPath('Startup') }
$ziel = Join-Path $ordner 'Chat-Arena.lnk'
$art = if ($Desktop) { 'Desktop-Verknuepfung' } else { 'Autostart' }

if ($Entfernen) {
    if (Test-Path $ziel) { Remove-Item $ziel; Write-Host "$art entfernt: $ziel" } else { Write-Host "Keine $art vorhanden." }
    return
}

$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($ziel)
$lnk.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$lnk.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $root 'start.ps1') + '"'
$lnk.WorkingDirectory = $root
$lnk.WindowStyle = 7
$lnk.Description = 'Chat-Arena (laufende Claude-Code-Chats, Agenten, Rueckfragen)'
# Symbol: Edge (das Fenster ist ein Edge-App-Fenster), sonst bleibt das PowerShell-Symbol
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($edge) { $lnk.IconLocation = "$edge,0" }
$lnk.Save()
Write-Host "$art eingerichtet: $ziel"
