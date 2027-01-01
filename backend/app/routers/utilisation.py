from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.database_models import ResourceUtilisation

router = APIRouter(
    prefix="/utilisation",
    tags=["Resource Utilisation"]
)


@router.get("/", deprecated=True)
def get_utilisation(db: Session = Depends(get_db)):
    """Deprecated: reads legacy static resource_utilisation table."""
    records = db.query(ResourceUtilisation).all()

    return records