$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
    throw "No se encontró Python. Instala Python 3.11 o superior y vuelve a intentarlo."
}

$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "Creando entorno virtual e instalando dependencias..." -ForegroundColor Cyan
    & $python.Source -m venv .venv
    & $venvPython -m pip install --upgrade pip
    & $venvPython -m pip install -r requirements.txt
}

$ecoHost = "127.0.0.1"
$ecoPort = "8765"
$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        if ($line -match '^\s*ECOE_HOST\s*=\s*(.+?)\s*$') { $ecoHost = $Matches[1].Trim('"', "'") }
        if ($line -match '^\s*ECOE_PORT\s*=\s*(.+?)\s*$') { $ecoPort = $Matches[1].Trim('"', "'") }
    }
}

$url = "http://${ecoHost}:${ecoPort}"
Write-Host "ECOE APS estará disponible en $url" -ForegroundColor Green
Write-Host "Mantén esta ventana abierta. Presiona Ctrl+C para cerrar el servidor."

Start-Job -ScriptBlock {
    param($targetHost, $targetPort, $targetUrl)
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 250
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $client.Connect($targetHost, [int]$targetPort)
            $client.Close()
            Start-Process $targetUrl
            break
        } catch { }
    }
} -ArgumentList $ecoHost, $ecoPort, $url | Out-Null

& $venvPython -m uvicorn app.main:app --host $ecoHost --port $ecoPort
