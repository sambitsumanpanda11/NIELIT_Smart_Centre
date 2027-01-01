# Start NIELIT Smart Centre in isolated DEMO MODE on localhost (127.0.0.1) only.
# Requires $env:DEMO_ADMIN_PASSWORD to be set beforehand (no default password).

if (-not $env:DEMO_ADMIN_PASSWORD) {
    Write-Error "ABORT: Set `$env:DEMO_ADMIN_PASSWORD before running start_demo.ps1 (no default allowed)."
    exit 1
}

$envLine = Get-Content "backend\.env" | Where-Object { $_ -match "^DATABASE_URL=" } | Select-Object -First 1
if (-not $envLine) {
    Write-Error "ABORT: DATABASE_URL not found in backend\.env."
    exit 1
}
$liveUrl = $envLine.Substring("DATABASE_URL=".Length).Trim().Trim('"').Trim("'")
$demoUrl = $liveUrl -replace '/[^/?]+(\?|$)', '/nielit_smart_centre_demo$1'

$env:DEMO_MODE = "true"
$env:DATABASE_URL = $demoUrl
$env:MQTT_USERNAME = ""
$env:MQTT_PASSWORD = ""

Write-Host "Starting DEMO backend on http://127.0.0.1:8000 (DB: nielit_smart_centre_demo, Email OFF, MQTT OFF)..."
Start-Process -NoNewWindow -FilePath ".\backend\venv\Scripts\python.exe" -ArgumentList "-m","uvicorn","app.main:app","--app-dir","backend","--host","127.0.0.1","--port","8000"

Write-Host "Starting DEMO frontend on http://127.0.0.1:5173..."
Start-Process -NoNewWindow -FilePath "npm.cmd" -ArgumentList "run","dev","--prefix","frontend","--","--host","127.0.0.1","--port","5173"
