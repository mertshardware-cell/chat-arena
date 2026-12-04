# Chat-Arena starten: Server unsichtbar im Hintergrund starten (falls nicht schon da), Fenster oeffnen.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1            (normal)
#   ... -KeinFenster                                                          (nur Server, z. B. fuer die Vorschau)
#
# Der Server liest nur lokale Dateien unter ~\.claude und %LOCALAPPDATA%\Claude-Data und hoert nur auf 127.0.0.1.
# Beenden: im Fenster unten rechts "Beenden" (das Fenster zu schliessen laesst den Server weiterlaufen).
# Nur ASCII im Quelltext (PS 5.1 liest .ps1 ohne BOM als 1252).
param(
    [switch]$KeinFenster,
    [int]$Port = 8797
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = "http://127.0.0.1:$Port/"

function Test-Laeuft {
    try { Invoke-WebRequest -Uri ($url + 'api/ping') -UseBasicParsing -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}

if (-not (Test-Laeuft)) {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { throw 'Node.js fehlt (https://nodejs.org).' }
    $logs = Join-Path $root 'logs'
    New-Item -ItemType Directory -Force $logs | Out-Null
    $env:CHAT_ARENA_PORT = [string]$Port
    Start-Process -FilePath $node.Source -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs 'server.log') -RedirectStandardError (Join-Path $logs 'server-fehler.log')
    for ($i = 0; $i -lt 40 -and -not (Test-Laeuft); $i++) { Start-Sleep -Milliseconds 250 }
    if (-not (Test-Laeuft)) { throw "Server startet nicht - siehe $logs\server-fehler.log" }
}

if (-not $KeinFenster) {
    # Edge im App-Modus = eigenes schmales Fenster ohne Adressleiste
    $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edge) { Start-Process $edge "--app=$url --window-size=560,980" } else { Start-Process $url }
}
