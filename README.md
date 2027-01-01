# NIELIT Smart Centre
### Intelligent Resource Utilisation, Biometric Attendance & Robotics–IoT Virtual Laboratory

An integrated smart-centre management platform designed to improve infrastructure utilisation, automate attendance monitoring, optimise academic scheduling, and support practical engineering education through interactive digital technologies.

---

## Overview

**NIELIT Smart Centre** is a web-based platform developed to support the digital transformation of academic and technical training environments.

It combines resource management, biometric attendance, analytics, intelligent scheduling, digital twin visualisation, and an expanding Robotics & IoT Virtual Laboratory into one unified application.

The platform aims to help administrators, faculty members, and staff monitor operations, understand resource utilisation, and manage academic activities more efficiently.

## Key Features

### 1. Smart Centre Dashboard
- Centralised application dashboard.
- Role-based access for administrators, faculty, and staff.
- Integrated navigation for different management modules.
- Secure authentication and session management.

### 2. Biometric Attendance Management
- Student attendance monitoring.
- Entry and exit event tracking.
- MQTT-based attendance event integration.
- Real-time attendance dashboard updates.
- Attendance records and Excel report export.

### 3. Digital Twin
- Interactive visualisation of classrooms and laboratories.
- Room and equipment information.
- PC occupancy monitoring.
- Workstation-level occupancy status.
- Master PC and instructor workstation representation.
- Visual resource utilisation monitoring.

### 4. Resource Utilisation Analytics
- Room utilisation analysis.
- Equipment and infrastructure monitoring.
- Historical utilisation insights.
- Identification of under-utilised and highly utilised resources.

### 5. Intelligent Scheduling & Optimisation
- Academic resource scheduling.
- Identification of scheduling conflicts.
- Rescheduling and resource allocation support.
- Optimisation using constraint-based techniques.

### 6. Robotics & IoT Virtual Laboratory

An independent virtual engineering laboratory designed to support practical learning through interactive 3D environments.

**Current implementation:**
- Arduino Uno R3 3D Board Explorer.
- Interactive component identification.
- Component information inspector.
- Searchable pin inspector.
- Digital and analog pin identification.
- 3D camera controls and board visualisation.

**Planned expansion:**
- Electronics and Microcontroller Laboratory.
- Circuit Design and Simulation.
- Robotics and Automation.
- IoT Development Laboratory.
- Drone Technology Laboratory.
- Learning Activities and Practical Experiments.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, JavaScript, HTML5, CSS3 |
| Build Tool | Vite |
| 3D Visualisation | Three.js, React Three Fiber, Drei |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| ORM | SQLAlchemy |
| Authentication | JWT, Argon2id |
| Messaging | RabbitMQ, MQTT |
| Data Processing | Python |
| Optimisation | OR-Tools |
| Version Control | Git, GitHub |

## System Architecture

```text
                  NIELIT SMART CENTRE
                          |
             React + Vite Frontend
                          |
        -----------------------------------
        |          |          |           |
     Dashboard  Digital    Analytics  Robotics & IoT
                Twin                  Virtual Lab
        |          |          |           |
        -----------------------------------
                          |
                    FastAPI Backend
                          |
             -------------------------
             |           |           |
         PostgreSQL   MQTT       Optimisation
                      Broker       Engine
             |
       Attendance, Users,
       Rooms, Equipment,
       Resource Records
```

## Project Structure

```text
nielit-smart_centre/
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── main.py
│   ├── migrations/
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── digitalTwin/
│   │   │   └── roboticsLab/
│   │   ├── pages/
│   │   └── App.jsx
│   └── package.json
│
├── database_backups/
└── README.md
```

*The structure above is a simplified overview; individual directories may contain additional modules.*

## Installation and Setup

### Prerequisites

- Python 3.10
- Node.js and npm
- PostgreSQL
- RabbitMQ (for MQTT-based attendance integration)
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/nielit-smart_centre.git
cd nielit-smart_centre
```

### 2. Backend Setup

```powershell
cd backend

python -m venv venv

.\venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

Configure the backend environment variables in a local `.env` file.

Do not commit database passwords, JWT secrets, SMTP credentials, or other sensitive configuration.

Start the backend:

```powershell
python -m uvicorn app.main:app --reload
```

Backend API:

`http://127.0.0.1:8000`

API documentation:

`http://127.0.0.1:8000/docs`

### 3. Frontend Setup

Open another terminal:

```powershell
cd frontend

npm install

npm run dev
```

Frontend:

`http://localhost:5173`

## Security

The platform includes security measures such as:

- JWT-based authentication.
- Password hashing using Argon2id.
- Role-based access control.
- Protected application routes.
- Restricted administrative operations.
- Environment-based secret configuration.

## User Roles

| Role | Access |
|---|---|
| Administrator | Administrative and system-wide operations |
| Faculty | Academic and permitted management features |
| Staff | Permitted operational and read-only features |

## Development Status

The platform is being developed incrementally, with an emphasis on modular architecture, technical accuracy, and preserving existing functionality.

- [x] Core dashboard and application foundation
- [x] Role-based access control
- [x] Biometric attendance integration
- [x] Digital Twin foundation
- [x] PC occupancy monitoring
- [x] Resource utilisation and scheduling foundation
- [x] Robotics & IoT Virtual Laboratory dashboard
- [x] Arduino Uno R3 3D Explorer implementation
- [ ] Circuit Design and Simulation
- [ ] Robotics and Automation modules
- [ ] IoT Virtual Laboratory expansion
- [ ] Drone Technology Laboratory
- [ ] Integrated practical learning activities

## Future Scope

- Advanced digital twin capabilities.
- Predictive resource utilisation.
- Automated academic scheduling.
- Interactive circuit construction and validation.
- Virtual robotics experiments.
- IoT device simulation and monitoring.
- Drone component exploration and learning.
- Engineering quizzes and practical assessments.

## Contribution

Contributions, suggestions, and technical improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Test your implementation.
5. Submit a pull request with a clear description.

## Author

**Developed as a smart-centre digital transformation and engineering education project at NIELIT Bhubaneswar.**

## License

Add an appropriate license before distributing or reusing this project. Until a license is included, the repository should not be assumed to grant permission for reuse.

---

*Building a smarter, more connected, and interactive technical learning environment.*
