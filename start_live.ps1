# Return cleanly to LIVE mode by clearing EVERY demo environment variable.
Remove-Item Env:\DEMO_MODE -ErrorAction SilentlyContinue
Remove-Item Env:\DEMO_ADMIN_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:\DEMO_DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:\DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:\MQTT_USERNAME -ErrorAction SilentlyContinue
Remove-Item Env:\MQTT_PASSWORD -ErrorAction SilentlyContinue

Write-Host "All demo environment variables cleared. Starting LIVE mode..."
Start-Process -NoNewWindow -FilePath ".\backend\venv\Scripts\python.exe" -ArgumentList "-m","uvicorn","app.main:app","--app-dir","backend","--host","127.0.0.1","--port","8000"
Start-Process -NoNewWindow -FilePath "npm.cmd" -ArgumentList "run","dev","--prefix","frontend","--","--host","127.0.0.1","--port","5173"
