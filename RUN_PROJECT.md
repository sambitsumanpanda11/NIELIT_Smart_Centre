# NIELIT Smart Centre - Execution & Operation Guide

Reference commands to start, run, and verify all services in the **NIELIT Bhubaneswar Smart Centre Resource Management & Digital Twin System**.

---

## Architecture Overview

```
+--------------------------------------------------------------+
|                    FRONTEND (React + Vite)                   |
|                   http://localhost:5173                      |
+------------------------------+-------------------------------+
                               | REST APIs
                               v
+--------------------------------------------------------------+
|                     BACKEND (FastAPI)                        |
|                   http://localhost:8000                      |
+------------------------------+-------------------------------+
                               |
                               v
+--------------------------------------------------------------+
|                    POSTGRESQL DATABASE                       |
|                   localhost:5432 (Postgres)                  |
+--------------------------------------------------------------+
```

---

## 1. Prerequisites Check

### Check PostgreSQL Service
```powershell
Get-Service *postgres*
```
*(If stopped, start it from Services or run: `Start-Service postgresql-x64-18`)*

---

## 2. Standard Startup Sequence

Open **2 separate terminal tabs/windows**:

### Terminal 1: FastAPI Backend
```powershell
cd d:\Project\nielit-smart_centre\backend
.\venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```
> **Single-command from project root:**
> ```powershell
> .\backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000
> ```

- **Interactive API Documentation (Swagger UI):** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### Terminal 2: React Frontend
```powershell
cd d:\Project\nielit-smart_centre\frontend
npm run dev
```
> **Single-command from project root:**
> ```powershell
> npm run dev --prefix frontend
> ```

- **Dashboard & Digital Twin Web App:** [http://localhost:5173](http://localhost:5173)

### Terminal 3: RabbitMQ MQTT Attendance Simulator
Set the dedicated RabbitMQ publisher credentials (never reuse the subscriber-only `MQTT_USERNAME` account):
```powershell
$env:MQTT_PUBLISHER_USERNAME = "nielit_mqtt_test_pub"
$env:MQTT_PUBLISHER_PASSWORD = "Jarvis"
.\backend\venv\Scripts\python.exe backend\test_attendance_mqtt.py --stream --students 60 --interval 0.5
```
*(Auto-discovers all Active classrooms and labs from PostgreSQL every 30s. If you forgot the publisher password, reset it with `rabbitmqctl.bat change_password nielit_mqtt_test_pub "<new-password>"`.)*

---

## 3. Attendance Reports & Excel Export (.xlsx)

### Option A: Download from Dashboard
1. Open `http://localhost:5173` and scroll to **Class-wise Biometric Student Attendance**.
2. Click the **`[Student Details]`** tab.
3. Click **`[Download Excel Sheet (.xlsx)]`**.

### Option B: Command Line Generator
```powershell
.\backend\venv\Scripts\python.exe backend\generate_attendance_excel.py
```

---

## 4. Lab PC Occupancy & Digital Twin (90 PCs)

| Lab | Room ID | Asset Codes | Total PCs |
| :--- | :---: | :--- | :---: |
| `LAB-1` (Computer Lab 1) | `3` | `PC-001..PC-003`, `LAB1-PC-04..LAB1-PC-30` | `30` |
| `LAB-2` (Computer Lab 2) | `4` | `PC-004`, `LAB2-PC-02..LAB2-PC-30` | `30` |
| `LAB-3` (AI and Data Lab) | `5` | `AILAB-PC-01..AILAB-PC-30` | `30` |

- **View Live PC Occupancy:** Open **Digital Twin (2D Map)** as an **Administrator** and click `LAB-1`, `LAB-2`, or `LAB-3`.
- **Admin API Endpoints** (`http://127.0.0.1:8000/docs`):
  - `POST /biometrics/punch` — Record biometric `ENTRY`/`EXIT` event (JSON).
  - `GET /biometrics/classes-attendance` — Room-wise attendance summary.
  - `GET /biometrics/pc-occupancy` — Live status for all 90 PCs.

  
  - `GET /biometrics/pc-occupancy/reconcile` — Read-only discrepancy check between `attendance_logs` and `pc_occupancy_sessions`.

---

## 5. Verification & Troubleshooting

### Verify Frontend Production Build
```powershell
npm run build --prefix frontend
```

### Check Port Status (8000, 5432)
```powershell
Test-NetConnection -Port 8000 -ComputerName 127.0.0.1
Test-NetConnection -Port 5432 -ComputerName 127.0.0.1
```

### Port 8000 Already in Use
```powershell
Get-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess
Stop-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess -Force
```
