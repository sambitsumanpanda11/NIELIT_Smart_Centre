from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.services.mqtt_service import start_mqtt, stop_mqtt
from app.core.deps import require_admin, require_authenticated


from app.routers.auth import router as auth_router
from app.routers.users import router as users_router
from app.routers.rooms import router as rooms_router
from app.routers.equipment import router as equipment_router
from app.routers.faculty import router as faculty_router
from app.routers.courses import router as courses_router
from app.routers.batches import router as batches_router
from app.routers.schedules import router as schedules_router
from app.routers.utilisation import router as utilisation_router
from app.routers.analytics import router as analytics_router
from app.routers import auto_scheduling
from app.routers import auto_rescheduling
from app.routers import forecast
from app.routers import optimization
from app.routers import anomaly_detection
from app.routers import alerts
from app.routers import biometrics
from app.routers import drone_lab
from app.routers import incubation
from app.routers import room_events
from app.routers import vlsi_lab
from app.routers import what_if_apply


@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.core.demo_mode import assert_demo_database_matches, is_demo_mode
    from app.database import engine

    if is_demo_mode():
        assert_demo_database_matches(engine)
    start_mqtt()
    yield
    stop_mqtt()


app = FastAPI(
    title="NIELIT Smart Centre API",
    description="Resource Utilisation, Analytics and Smart Scheduling System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000"
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(rooms_router, dependencies=[Depends(require_authenticated)])
app.include_router(equipment_router, dependencies=[Depends(require_authenticated)])
app.include_router(faculty_router, dependencies=[Depends(require_authenticated)])
app.include_router(courses_router, dependencies=[Depends(require_authenticated)])
app.include_router(batches_router, dependencies=[Depends(require_authenticated)])
app.include_router(schedules_router, dependencies=[Depends(require_authenticated)])
app.include_router(utilisation_router, dependencies=[Depends(require_authenticated)])
app.include_router(analytics_router, dependencies=[Depends(require_authenticated)])
app.include_router(auto_scheduling.router, dependencies=[Depends(require_admin)])
app.include_router(auto_rescheduling.router, dependencies=[Depends(require_admin)])
app.include_router(forecast.router, dependencies=[Depends(require_authenticated)])
app.include_router(optimization.router, dependencies=[Depends(require_admin)])
app.include_router(anomaly_detection.router, dependencies=[Depends(require_authenticated)])
app.include_router(alerts.router, dependencies=[Depends(require_authenticated)])
app.include_router(biometrics.router, dependencies=[Depends(require_authenticated)])
app.include_router(drone_lab.router, dependencies=[Depends(require_authenticated)])
app.include_router(incubation.router, dependencies=[Depends(require_authenticated)])
app.include_router(room_events.router, dependencies=[Depends(require_authenticated)])
app.include_router(vlsi_lab.router, dependencies=[Depends(require_authenticated)])
app.include_router(what_if_apply.router, dependencies=[Depends(require_admin)])



@app.get("/app-mode")
def get_app_mode():
    from app.core.demo_mode import is_demo_mode

    return {"demo_mode": is_demo_mode()}


@app.get("/")
def root():
    return {
        "message": "NIELIT Smart Centre API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }
