# Reset the isolated demo database (nielit_smart_centre_demo) with fresh synthetic data.
# Requires $env:DEMO_ADMIN_PASSWORD (no default). Never touches the live database.

if (-not $env:DEMO_ADMIN_PASSWORD) {
    Write-Error "ABORT: Set `$env:DEMO_ADMIN_PASSWORD before running reset_demo.ps1 (no default allowed)."
    exit 1
}

.\backend\venv\Scripts\python.exe backend\scripts\seed_demo_db.py --reset
