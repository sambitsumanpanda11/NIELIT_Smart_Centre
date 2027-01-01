from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.anomaly_detection_service import detect_room_anomalies

router = APIRouter(
    prefix="/anomalies",
    tags=["Anomaly Detection"]
)


@router.get("/room-utilisation")
def get_room_utilisation_anomalies(
    db: Session = Depends(get_db)
):
    return detect_room_anomalies(db)
